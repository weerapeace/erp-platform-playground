"use client";

/**
 * 🧠 ผู้ช่วยของฉัน (หน้า /account/assistant · เจ้าของเลือก 2026-12-01 แบบ A + ข้อ 1,2,3,6 · รอบ 8 ความจำกลาง 2026-12-07)
 *   แท็บ ความจำ: ./memory-tab — หมวด · แบรนด์ · ค้น/สถานะ · แก้ · ปิดไว้ · ลืม (ลบจริงใน 24 ชม. ย้อนได้) · กันข้อมูลอ่อนไหว · เตือนซ้ำ/ขัดกัน
 *   แท็บ ประวัติ: ./history-tab — ใครสั่ง · ช่องทางไหน · เมื่อไร
 *   แท็บ สั่งอะไรได้: รายการจากระบบจริง (lib/assistant-capabilities) + ช่องทางที่บัญชีนี้ใช้ได้ + ช่องลองพิมพ์ (ไม่ทำจริง · สมองไมค์/LINE)
 *   แท็บ ตั้งค่า: ค่าตั้งผู้ช่วยรายคน (ให้จำ · ตอบสั้นเวลาพูด · ส่งลิงก์เข้า LINE) — เปลี่ยนแล้วย้อนได้
 * API: /api/assistant · /api/assistant/memories · /api/assistant/prefs · คู่มือ docs/assistant-memory.md
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { CopyButton } from "@/components/copy-button";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ToggleSwitch } from "@/components/toggle-switch";
import { ErrorState, LoadingState } from "@/components/state-views";
import { ASSISTANT_PREF_INFO, type AssistantMemory, type AssistantPrefs, type MemoryPerms } from "@/lib/assistant-memory";
import { MemoryTab, type BrandOpt, type MemoryUpdater } from "@/components/assistant/memory-tab";
import { HistoryTab } from "@/components/assistant/history-tab";
import { CAP_CHANNEL_LABEL, CAP_TOPICS, type CapItem } from "@/lib/assistant-capabilities";

type Channels = { claude: boolean; claude_mode: string; lang: string; mic: boolean; line: boolean; line_linked: boolean; can_manage_voice: boolean };
type Data = { memories: AssistantMemory[]; prefs: AssistantPrefs; can_team: boolean; perms: MemoryPerms; brands: BrandOpt[]; channels: Channels; capabilities: CapItem[] };
type Tab = "memory" | "history" | "caps" | "settings";
const TABS: Tab[] = ["memory", "history", "caps", "settings"];

const json = (body: unknown) => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function AssistantPage() {
  const toast = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const tab: Tab = (TABS as string[]).includes(sp.get("tab") ?? "") ? (sp.get("tab") as Tab) : "memory";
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
  // อัปเดตรายการแบบอิงค่าล่าสุด (ปุ่มย้อนในแจ้งผลกดทีหลังได้ ไม่ทับของที่เปลี่ยนไปแล้ว)
  const updateMemories: MemoryUpdater = useCallback((fn) => setData((d) => (d ? { ...d, memories: fn(d.memories) } : d)), []);

  if (error) return <ErrorState title="โหลดหน้าผู้ช่วยไม่สำเร็จ" hint={error} onRetry={() => void load()} />;
  if (!data) return <LoadingState rows={6} />;
  const activeCount = data.memories.filter((m) => !m.disabled_at && !m.archived_at).length;

  return (
    <div className="space-y-4">
      <ScrollTabs activeKey={tab} className="border-b border-slate-200">
        {([["memory", "ความจำ", "i:bulb"], ["history", "ประวัติ", "i:history"], ["caps", "สั่งอะไรได้", "i:list-details"], ["settings", "ตั้งค่า", "i:settings"]] as const).map(([k, label, icon]) => (
          <button key={k} type="button" data-tab-key={k} onClick={() => setTab(k)}
            className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${tab === k ? "border-violet-600 font-medium text-violet-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
            <Icon value={icon} /> {label}{k === "memory" && activeCount ? <span className="text-xs text-slate-400">({activeCount})</span> : null}
          </button>
        ))}
      </ScrollTabs>
      {tab === "memory" && <MemoryTab memories={data.memories} prefs={data.prefs} perms={data.perms} brands={data.brands} onChange={updateMemories} toast={toast} />}
      {tab === "history" && <HistoryTab />}
      {tab === "caps" && <CapsTab data={data} />}
      {tab === "settings" && <SettingsTab data={data} onPrefs={(prefs) => setData({ ...data, prefs })} toast={toast} />}
    </div>
  );
}

type ToastApi = ReturnType<typeof useToast>;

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
