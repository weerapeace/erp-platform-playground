"use client";

/**
 * 🧠 ผู้ช่วยของฉัน (หน้า /account/assistant · เจ้าของเลือก 2026-12-01 แบบ A + ข้อ 1,2,3,6)
 *   แท็บ ความจำ: เรื่องที่สั่งให้จำ (Claude เสียง · ไมค์ ERP · LINE · พิมพ์เอง) — แก้ · ลบเข้าถัง (ย้อนได้) · กู้ · ลบถาวรจากถัง · ความจำทีม (ai_connect.manage)
 *   แท็บ สั่งอะไรได้: รายการจากระบบจริง (lib/assistant-capabilities) + ช่องทางที่บัญชีนี้ใช้ได้ + ช่องลองพิมพ์ (ไม่ทำจริง · สมองไมค์/LINE)
 *   แท็บ ตั้งค่า: ค่าตั้งผู้ช่วยรายคน (ให้จำ · ตอบสั้นเวลาพูด · ส่งลิงก์เข้า LINE) — เปลี่ยนแล้วย้อนได้
 * API: /api/assistant · /api/assistant/memories · /api/assistant/prefs · คู่มือ docs/assistant-memory.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { CopyButton } from "@/components/copy-button";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { SaveButton } from "@/components/save-button";
import { ToggleSwitch } from "@/components/toggle-switch";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import {
  ASSISTANT_PREF_INFO, MEMORY_LIMITS, MEMORY_SOURCE_LABEL, type AssistantMemory, type AssistantPrefs, type MemoryScope,
} from "@/lib/assistant-memory";
import { CAP_CHANNEL_LABEL, CAP_TOPICS, type CapItem } from "@/lib/assistant-capabilities";

type Channels = { claude: boolean; claude_mode: string; lang: string; mic: boolean; line: boolean; line_linked: boolean; can_manage_voice: boolean };
type Data = { memories: AssistantMemory[]; prefs: AssistantPrefs; can_team: boolean; channels: Channels; capabilities: CapItem[] };
type Tab = "memory" | "caps" | "settings";

const fmt = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)}`;
};
const json = (body: unknown) => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function AssistantPage() {
  const toast = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const tab: Tab = sp.get("tab") === "caps" ? "caps" : sp.get("tab") === "settings" ? "settings" : "memory";
  const setTab = (t: Tab) => router.replace(t === "memory" ? "/account/assistant" : `/account/assistant?tab=${t}`, { scroll: false });
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await apiFetch("/api/assistant");
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setData(j.data as Data);
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error) return <ErrorState title="โหลดหน้าผู้ช่วยไม่สำเร็จ" hint={error} onRetry={() => void load()} />;
  if (!data) return <LoadingState rows={6} />;

  return (
    <div className="space-y-4">
      <ScrollTabs activeKey={tab} className="border-b border-slate-200">
        {([["memory", "ความจำ", "i:bulb"], ["caps", "สั่งอะไรได้", "i:list-details"], ["settings", "ตั้งค่า", "i:settings"]] as const).map(([k, label, icon]) => (
          <button key={k} type="button" data-tab-key={k} onClick={() => setTab(k)}
            className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${tab === k ? "border-violet-600 font-medium text-violet-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
            <Icon value={icon} /> {label}{k === "memory" && data.memories.length ? <span className="text-xs text-slate-400">({data.memories.length})</span> : null}
          </button>
        ))}
      </ScrollTabs>
      {tab === "memory" && <MemoryTab data={data} onChange={(memories) => setData({ ...data, memories })} toast={toast} />}
      {tab === "caps" && <CapsTab data={data} />}
      {tab === "settings" && <SettingsTab data={data} onPrefs={(prefs) => setData({ ...data, prefs })} toast={toast} />}
    </div>
  );
}

type ToastApi = ReturnType<typeof useToast>;

/* ─────────── ความจำ ─────────── */
function MemoryTab({ data, onChange, toast }: { data: Data; onChange: (m: AssistantMemory[]) => void; toast: ToastApi }) {
  const [text, setText] = useState("");
  const [scope, setScope] = useState<MemoryScope>("mine");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string; scope: MemoryScope } | null>(null);
  const [trash, setTrash] = useState<AssistantMemory[] | null>(null);
  const [purge, setPurge] = useState<AssistantMemory | null>(null);
  const [busy, setBusy] = useState(false);
  const list = data.memories;
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const src = trash ?? list;
    return words.length ? src.filter((m) => words.every((w) => m.text.toLowerCase().includes(w))) : src;
  }, [q, list, trash]);

  const add = async () => {
    if (!text.trim()) { toast.warning("พิมพ์เรื่องที่จะให้จำก่อน"); return; }
    const r = await apiFetch("/api/assistant/memories", { method: "POST", ...json({ text, scope }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || "บันทึกไม่สำเร็จ"); return; }
    setText("");
    const m = j.data as AssistantMemory;
    onChange([m, ...list.filter((x) => x.id !== m.id)]);
    toast.success("จำไว้แล้ว");
  };
  const saveEdit = async () => {
    if (!editing) return;
    const r = await apiFetch(`/api/assistant/memories/${editing.id}`, { method: "PATCH", ...json({ text: editing.text, scope: editing.scope }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || "แก้ไม่สำเร็จ"); return; }
    const before = list.find((x) => x.id === editing.id);
    onChange(list.map((x) => (x.id === editing.id ? (j.data as AssistantMemory) : x)));
    setEditing(null);
    if (before) toast.undo("แก้แล้ว", async () => {
      const u = await apiFetch(`/api/assistant/memories/${before.id}`, { method: "PATCH", ...json({ text: before.text, scope: before.scope }) });
      const uj = await u.json().catch(() => ({}));
      if (u.ok) onChange(list.map((x) => (x.id === before.id ? (uj.data as AssistantMemory) : x)));
    });
  };
  const archive = async (m: AssistantMemory) => {
    const r = await apiFetch(`/api/assistant/memories/${m.id}`, { method: "PATCH", ...json({ op: "archive" }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || "ลบไม่สำเร็จ"); return; }
    const rest = list.filter((x) => x.id !== m.id);
    onChange(rest);
    toast.undo("ลบเข้าถังแล้ว", async () => {
      const u = await apiFetch(`/api/assistant/memories/${m.id}`, { method: "PATCH", ...json({ op: "restore" }) });
      if (u.ok) onChange([m, ...rest]);
    });
  };
  const openTrash = async () => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/assistant/memories?trash=1");
      const j = await r.json().catch(() => ({}));
      setTrash((j.data ?? []) as AssistantMemory[]);
    } finally { setBusy(false); }
  };
  const restore = async (m: AssistantMemory) => {
    const r = await apiFetch(`/api/assistant/memories/${m.id}`, { method: "PATCH", ...json({ op: "restore" }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || "กู้ไม่สำเร็จ"); return; }
    setTrash((t) => (t ?? []).filter((x) => x.id !== m.id));
    onChange([{ ...m, archived_at: null }, ...list]);
    toast.success("กู้คืนแล้ว");
  };
  const doPurge = async () => {
    if (!purge) return;
    setBusy(true);
    try {
      const r = await apiFetch(`/api/assistant/memories/${purge.id}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error || "ลบไม่สำเร็จ"); return; }
      setTrash((t) => (t ?? []).filter((x) => x.id !== purge.id));
      toast.success("ลบถาวรแล้ว");
    } finally { setBusy(false); setPurge(null); }
  };
  const canEdit = (m: AssistantMemory) => m.scope === "mine" || data.can_team;

  return (
    <div className="space-y-3">
      {!data.prefs.remember && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          ปิดการจำไว้อยู่ — ผู้ช่วยจะไม่จดเพิ่มและไม่ใช้ความจำส่วนตัวของคุณ (ความจำทีมยังใช้) · เปิดได้ที่แท็บ ตั้งค่า
        </div>
      )}
      {!trash && (
        <section className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-1 text-sm font-medium text-slate-800">ให้จำเรื่องใหม่</div>
          <p className="mb-2 text-xs text-slate-500">หรือพูดกับ Claude / ไมค์ใน ERP / LINE ว่า &quot;จำไว้ว่า…&quot; — ผู้ช่วยทุกช่องทางใช้ความจำชุดนี้</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={MEMORY_LIMITS.chars} placeholder="เช่น Eva ดูแลแบรนด์ JEAN10"
              onKeyDown={(e) => { if (e.key === "Enter") void add(); }}
              className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm" />
            {data.can_team && (
              <select value={scope} onChange={(e) => setScope(e.target.value as MemoryScope)} className="h-9 rounded-lg border border-slate-200 px-2 text-sm">
                <option value="mine">ของฉัน</option>
                <option value="team">ทั้งทีม</option>
              </select>
            )}
            <SaveButton onSave={add} label="จำไว้" shortcut={false} />
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นความจำ" className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm" />
        {trash
          ? <button type="button" onClick={() => setTrash(null)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm"><Icon value="i:arrow-left" /> กลับ</button>
          : <button type="button" disabled={busy} onClick={() => void openTrash()} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600"><Icon value="i:trash" /> ถังขยะ</button>}
      </div>

      {shown.length === 0 ? (
        <EmptyState icon={<Icon value={trash ? "i:trash" : "i:bulb"} />} title={trash ? "ถังขยะว่าง" : q ? "ไม่เจอความจำที่ตรงคำค้น" : "ยังไม่มีความจำ"}
          hint={trash ? undefined : q ? undefined : "พูดว่า \"จำไว้ว่า…\" กับผู้ช่วย หรือพิมพ์ด้านบน"} onClearFilters={q ? () => setQ("") : undefined} />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {shown.map((m) => (
            <li key={m.id} className="flex items-start gap-3 px-3 py-2.5">
              <Icon value={m.scope === "team" ? "i:users" : "i:bulb"} className="mt-0.5 text-slate-400" />
              <div className="min-w-0 flex-1">
                {editing?.id === m.id ? (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input autoFocus value={editing.text} maxLength={MEMORY_LIMITS.chars} onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); }}
                      className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-sm" />
                    {data.can_team && (
                      <select value={editing.scope} onChange={(e) => setEditing({ ...editing, scope: e.target.value as MemoryScope })} className="h-9 rounded-lg border border-slate-200 px-2 text-sm">
                        <option value="mine">ของฉัน</option><option value="team">ทั้งทีม</option>
                      </select>
                    )}
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setEditing(null)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm">ยกเลิก</button>
                      <SaveButton onSave={saveEdit} size="sm" />
                    </div>
                  </div>
                ) : (
                  <div className="text-sm text-slate-800 [overflow-wrap:anywhere]">{m.text}</div>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  <span className={`rounded-full px-2 py-0.5 ${m.scope === "team" ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-600"}`}>{m.scope === "team" ? "ทีม" : "ของฉัน"}</span>
                  <span>จาก {MEMORY_SOURCE_LABEL[m.source]} · {m.created_by_name ?? "-"} · {fmt(m.created_at)}</span>
                  {m.updated_at !== m.created_at && m.updated_by_name && <span>· แก้โดย {m.updated_by_name} {fmt(m.updated_at)}</span>}
                </div>
              </div>
              {canEdit(m) && editing?.id !== m.id && (
                <div className="flex shrink-0 gap-1">
                  {trash ? (<>
                    <button type="button" onClick={() => void restore(m)} className="h-8 rounded-md border border-slate-200 px-2 text-xs" title="กู้คืน"><Icon value="i:arrow-back-up" /> กู้</button>
                    <button type="button" onClick={() => setPurge(m)} className="h-8 rounded-md border border-rose-200 px-2 text-xs text-rose-700" title="ลบถาวร"><Icon value="i:trash-x" /></button>
                  </>) : (<>
                    <button type="button" onClick={() => setEditing({ id: m.id, text: m.text, scope: m.scope })} className="h-8 w-8 rounded-md border border-slate-200 text-slate-600" title="แก้" aria-label="แก้"><Icon value="i:pencil" /></button>
                    <button type="button" onClick={() => void archive(m)} className="h-8 w-8 rounded-md border border-slate-200 text-slate-600" title="ลบ (เข้าถัง)" aria-label="ลบ"><Icon value="i:trash" /></button>
                  </>)}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={!!purge} onClose={() => { if (!busy) setPurge(null); }} onConfirm={() => void doPurge()} loading={busy}
        title="ลบถาวร?" message={`"${purge?.text ?? ""}" จะหายถาวร กู้คืนไม่ได้`} confirmText="ลบถาวร" variant="danger" />
    </div>
  );
}

/* ─────────── สั่งอะไรได้ ─────────── */
function CapsTab({ data }: { data: Data }) {
  const ch = data.channels;
  const [tryText, setTryText] = useState("");
  const [trying, setTrying] = useState(false);
  const [tryOut, setTryOut] = useState<{ say: string; action: string } | null>(null);
  const runTry = async (text = tryText) => {
    const t = text.trim();
    if (!t) return;
    setTryText(t); setTrying(true); setTryOut(null);
    try {
      const r = await apiFetch("/api/voice-assistant/command", { method: "POST", ...json({ text: t, dry: true }) });
      const j = await r.json().catch(() => ({}));
      setTryOut(r.ok ? { say: String(j.say ?? ""), action: String(j.action ?? "none") } : { say: j.error || "ลองไม่สำเร็จ", action: "error" });
    } catch { setTryOut({ say: "เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", action: "error" }); } finally { setTrying(false); }
  };
  const byTopic = CAP_TOPICS.map((t) => ({ ...t, items: data.capabilities.filter((c) => c.topic === t.key) })).filter((g) => g.items.length);
  const chip = (on: boolean, label: string, href: string | null, why?: string) => (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${on ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-50 text-slate-500"}`} title={why}>
      <Icon value={on ? "i:circle-check" : "i:circle-x"} /> {label} {!on && why ? <span className="text-slate-400">· {why}</span> : null}
      {href && <Link href={href} className="ml-1 underline">ตั้งค่า</Link>}
    </span>
  );

  return (
    <div className="space-y-3">
      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="mb-2 text-sm font-medium text-slate-800">ช่องทางของคุณ</div>
        <div className="flex flex-wrap gap-2">
          {chip(ch.claude, "Claude (แอป/เสียง)", "/account/ai-connect", ch.claude ? undefined : "ยังไม่ได้เปิดให้บัญชีนี้")}
          {chip(ch.mic, "ไมค์ใน ERP", ch.can_manage_voice ? "/admin/voice-assistant" : null, ch.mic ? undefined : "ผู้ดูแลยังไม่เปิด")}
          {chip(ch.line, "LINE", "/account/line", ch.line ? undefined : ch.line_linked ? "ผู้ดูแลยังไม่เปิด" : "ยังไม่ได้ผูก LINE")}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="mb-1 text-sm font-medium text-slate-800">ลองพิมพ์คำสั่ง (ไม่ทำจริง)</div>
        <p className="mb-2 text-xs text-slate-500">ลองกับผู้ช่วยไมค์/LINE ว่าเข้าใจไหม · คำสั่งของ Claude ให้พูดในแอป Claude</p>
        {ch.mic ? (<>
          <div className="flex gap-2">
            <input value={tryText} onChange={(e) => setTryText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void runTry(); }} placeholder="เช่น จำไว้ว่า Eva ดูแล JEAN10"
              className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm" />
            <button type="button" disabled={trying} onClick={() => void runTry()} className="h-9 shrink-0 rounded-lg bg-violet-600 px-3 text-sm text-white disabled:opacity-50">{trying ? "กำลังลอง…" : "ลอง"}</button>
          </div>
          {tryOut && (
            <div className={`mt-2 rounded-lg px-3 py-2 text-sm ${tryOut.action === "error" ? "bg-rose-50 text-rose-700" : "bg-slate-50 text-slate-700"}`}>
              {tryOut.say}{tryOut.action !== "error" && tryOut.action !== "none" && <span className="ml-2 text-xs text-slate-400">(คำสั่ง: {tryOut.action})</span>}
            </div>
          )}
        </>) : <div className="text-xs text-slate-400">ลองได้เมื่อผู้ดูแลเปิดผู้ช่วยไมค์ให้บัญชีนี้</div>}
      </section>

      {byTopic.map((g) => (
        <section key={g.key} className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center gap-1.5 border-b border-slate-100 px-3 py-2 text-sm font-medium text-slate-800"><Icon value={g.icon} /> {g.label}</div>
          <ul className="divide-y divide-slate-100">
            {g.items.map((c) => {
              const micOk = c.channels.some((x) => x.ch === "mic" && x.on);
              return (
                <li key={c.key} className="flex flex-col gap-1.5 px-3 py-2.5 sm:flex-row sm:items-start sm:gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm text-slate-800">{c.label}</div>
                    {c.examples.map((ex) => (
                      <div key={ex} className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                        <span className="[overflow-wrap:anywhere]">ลองพูด: &quot;{ex}&quot;</span>
                        {micOk ? <button type="button" onClick={() => void runTry(ex)} className="rounded border border-slate-200 px-1.5 text-[11px] text-violet-700">ลอง</button> : <CopyButton value={ex} title="คัดลอกประโยคไปพูดกับ Claude" />}
                      </div>
                    ))}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-1">
                    {c.channels.map((x) => (
                      <span key={x.ch} title={x.why} className={`rounded-full px-2 py-0.5 text-[11px] ${x.on ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-400 line-through"}`}>{CAP_CHANNEL_LABEL[x.ch]}</span>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/* ─────────── ตั้งค่า ─────────── */
function SettingsTab({ data, onPrefs, toast }: { data: Data; onPrefs: (p: AssistantPrefs) => void; toast: ToastApi }) {
  const [saving, setSaving] = useState<keyof AssistantPrefs | null>(null);
  const put = async (patch: Partial<AssistantPrefs>) => {
    const r = await apiFetch("/api/assistant/prefs", { method: "PUT", ...json(patch) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "บันทึกไม่สำเร็จ");
    return j as { data: AssistantPrefs; before: AssistantPrefs };
  };
  const toggle = async (k: keyof AssistantPrefs, v: boolean) => {
    setSaving(k);
    try {
      const j = await put({ [k]: v });
      onPrefs(j.data);
      toast.undo("บันทึกแล้ว", async () => { const u = await put({ [k]: j.before[k] }); onPrefs(u.data); });
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(null); }
  };
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {ASSISTANT_PREF_INFO.map((p) => (
          <li key={p.key} className="flex items-start gap-3 px-3 py-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm text-slate-800">{p.label}</div>
              <div className="text-xs text-slate-500">{p.desc}</div>
            </div>
            <ToggleSwitch on={data.prefs[p.key]} disabled={saving === p.key} onChange={(v) => void toggle(p.key, v)} label={p.label} />
          </li>
        ))}
      </ul>
      <section className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600 space-y-1.5">
        <div>ภาษาที่ Claude คุย: <b>{data.channels.lang === "en" ? "English" : data.channels.lang === "my" ? "Burmese" : "ไทย"}</b> · วิธีบันทึก: <b>{data.channels.claude_mode}</b> — เปลี่ยน/ดูที่ <Link href="/account/ai-connect" className="text-violet-700 underline">เชื่อมต่อ Claude / Codex</Link></div>
        <div>ผูก LINE เพื่อสั่งงานในแชตและรับลิงก์: <Link href="/account/line" className="text-violet-700 underline">ผูกบัญชี LINE</Link>{data.channels.line_linked ? " (ผูกแล้ว)" : " (ยังไม่ได้ผูก)"}</div>
        {data.channels.can_manage_voice && <div>ผู้ดูแล: เปิด/ปิดคำสั่งรายตัวของไมค์และ LINE ที่ <Link href="/admin/voice-assistant" className="text-violet-700 underline">ตั้งค่าผู้ช่วยเสียง</Link></div>}
      </section>
    </div>
  );
}
