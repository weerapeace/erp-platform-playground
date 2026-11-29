"use client";

/**
 * แท็บ LINE ในหน้าตั้งค่าผู้ช่วย (/admin/voice-assistant) — สั่งงาน ERP ผ่านแชตบอทบริษัท (เจ้าของเลือก 2026-11-29 แบบ A)
 *   - เปิด/ปิดช่องทาง LINE ทั้งหมด · เปิด/ปิดรายคำสั่งเฉพาะใน LINE · บอกว่าใน LINE ทำแบบไหน (VOICE_LINE_HOW)
 *   - ใครผูก LINE กับบัญชี ERP แล้ว (ยกเลิกผูกได้ — ต้องยืนยัน เพราะเขาต้องผูกใหม่เอง)
 *   - ลองพิมพ์แบบ LINE: ดูข้อความ/การ์ดที่บอทจะตอบ (ไม่ส่งเข้า LINE จริง)
 * ค่าที่แก้ในแท็บนี้บันทึกพร้อมแท็บคำสั่ง (แถบ "บันทึก" ล่างจอ · มีย้อนกลับ) · คู่มือ docs/voice-assistant.md
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { ToggleSwitch } from "@/components/toggle-switch";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { ErrorState, LoadingState, EmptyState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import {
  VOICE_COMMAND_INFO, VOICE_COMMANDS, VOICE_LIMITS, VOICE_LINE_HOW, VOICE_LINE_UNSUPPORTED, voiceLineOf,
  type VoiceCommandKey, type VoiceSettings,
} from "@/lib/voice-assistant";

type Person = { user_id: string; name: string; role: string | null; via: "account" | "employee"; hr_confirmed?: boolean };
type Overview = { bot: { name: string; basic_id: string | null; ready: boolean } | null; people: Person[]; active_users: number | null };

export function VoiceLineTab({ draft, setDraft }: { draft: VoiceSettings; setDraft: (fn: (d: VoiceSettings | null) => VoiceSettings | null) => void }) {
  const toast = useToast();
  const [ov, setOv] = useState<Overview | null>(null);
  const [err, setErr] = useState("");
  const [unlink, setUnlink] = useState<Person | null>(null);
  const [busy, setBusy] = useState(false);
  const line = voiceLineOf(draft);

  const load = async () => {
    setErr("");
    try {
      const j = await apiFetch("/api/voice-assistant/settings?view=line").then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setOv(j as Overview);
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดข้อมูล LINE ไม่สำเร็จ"); }
  };
  useEffect(() => { void load(); }, []);

  const setLine = (patch: Partial<typeof line>) => setDraft((d) => (d ? { ...d, line: { ...voiceLineOf(d), ...patch } } : d));
  const toggleCmd = (k: VoiceCommandKey, on: boolean) => setLine({ off: on ? line.off.filter((x) => x !== k) : [...new Set([...line.off, k])] });

  const doUnlink = async () => {
    if (!unlink) return;
    setBusy(true);
    try {
      const r = await apiFetch(`/api/account/line-link?user_id=${encodeURIComponent(unlink.user_id)}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "ยกเลิกผูกไม่สำเร็จ");
      toast.success(`ยกเลิกผูก LINE ของ ${unlink.name} แล้ว — ถ้าจะใช้อีก ให้เขาผูกใหม่ที่เมนูโปรไฟล์`);
      setUnlink(null); void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ยกเลิกผูกไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-3">
        <Stat label="บอท" value={ov?.bot ? ov.bot.name : ov ? "ยังไม่ได้ตั้งบอทบริษัท" : "…"} tone={ov?.bot ? "ok" : ov ? "warn" : undefined} sub={ov?.bot?.basic_id ?? (ov && !ov.bot ? "ตั้งที่ จัดการ LINE" : undefined)} />
        <Stat label="ผูก LINE กับบัญชีแล้ว" value={ov ? `${ov.people.length}${ov.active_users ? ` / ${ov.active_users}` : ""} คน` : "…"} sub="คนอื่นผูกเองที่ เมนูโปรไฟล์ → ผูก LINE" />
        <Stat label="ค่าตอบในแชต" value="ฟรี" sub={`ค่า AI ~0.03–0.05 บาท/คำสั่ง (ศูนย์ AI)`} />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3 flex items-center gap-3">
        <span className="h-9 w-9 shrink-0 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center"><Icon name="brand-line" size={18} /></span>
        <span className="flex-1 min-w-0">
          <span className="block text-[14px] font-medium text-slate-800">สั่งงานผ่าน LINE</span>
          <span className="block text-[12px] text-slate-500">คนที่ผูก LINE กับบัญชี ERP พิมพ์หรือส่งเสียงในแชตบอทบริษัทได้ · สิทธิ์เท่าบัญชีของเขา · ไม่บันทึกจากแชต (ส่งลิงก์ฟอร์มให้กดเอง)</span>
        </span>
        <ToggleSwitch on={line.enabled} onChange={(v) => setLine({ enabled: v })} title={line.enabled ? "ปิดสั่งงานผ่าน LINE" : "เปิดสั่งงานผ่าน LINE"} />
      </div>

      <div className={`rounded-xl border border-slate-200 bg-white overflow-x-auto ${line.enabled ? "" : "opacity-60"}`}>
        <table className="w-full min-w-[520px] text-[13px]">
          <thead><tr className="text-left text-[12px] text-slate-500 border-b border-slate-100">
            <th className="px-3 py-2 font-normal w-[30%]">คำสั่ง</th><th className="px-2 py-2 font-normal w-16">เว็บ</th><th className="px-2 py-2 font-normal w-20">LINE</th><th className="px-3 py-2 font-normal">ในไลน์ทำแบบไหน</th>
          </tr></thead>
          <tbody>
            {VOICE_COMMANDS.map((k) => {
              const web = draft.commands[k].enabled;
              const unsupported = VOICE_LINE_UNSUPPORTED.includes(k);
              const on = web && !unsupported && !line.off.includes(k);
              return (
                <tr key={k} className="border-b border-slate-50 last:border-0 align-top">
                  <td className="px-3 py-2 text-slate-800">{VOICE_COMMAND_INFO[k].label}</td>
                  <td className="px-2 py-2">{web ? <Icon name="check" size={15} className="text-emerald-600" /> : <span className="text-[12px] text-slate-400">ปิด</span>}</td>
                  <td className="px-2 py-2">
                    {unsupported ? <span className="text-[12px] text-slate-400">—</span>
                      : !web ? <span className="text-[12px] text-slate-400" title="เปิดที่แท็บคำสั่งก่อน">ปิดบนเว็บ</span>
                      : <ToggleSwitch on={on} onChange={(v) => toggleCmd(k, v)} title={on ? "ปิดเฉพาะใน LINE" : "เปิดใน LINE"} />}
                  </td>
                  <td className="px-3 py-2 text-[12px] text-slate-500">{VOICE_LINE_HOW[k]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="px-3 py-2 border-b border-slate-100 flex items-center gap-2">
            <span className="text-[13px] font-medium text-slate-800 flex-1">คนที่ผูก LINE กับบัญชี ERP</span>
            <Link href="/payroll/line-members" className="text-[12px] text-indigo-600 hover:underline">พนักงานผูก LINE</Link>
          </div>
          {err ? <div className="p-3"><ErrorState title={err} onRetry={() => void load()} /></div>
            : !ov ? <LoadingState />
            : !ov.people.length ? <div className="p-3"><EmptyState title="ยังไม่มีใครผูก" hint="ให้แต่ละคนเปิด เมนูโปรไฟล์ → ผูก LINE (หรือหน้า /account/line) แล้วเพิ่มเพื่อนบอทบริษัท" /></div>
            : (
              <ul className="divide-y divide-slate-100">
                {ov.people.map((p) => (
                  <li key={p.user_id} className="px-3 py-2 flex items-center gap-2 text-[13px]">
                    <span className="flex-1 min-w-0">
                      <span className="text-slate-800">{p.name}</span>
                      <span className="ml-1.5 text-[11px] text-slate-400">{p.role ?? ""} · {p.via === "account" ? "ผูกเอง" : "บัตรพนักงาน"}</span>
                      {p.via === "employee" && !p.hr_confirmed && <span className="ml-1.5 rounded-full bg-amber-50 px-1.5 text-[11px] text-amber-700">รอ HR ยืนยัน (ยังสั่งงานไม่ได้)</span>}
                    </span>
                    {p.via === "account" && (
                      <button type="button" onClick={() => setUnlink(p)} className="h-7 px-2 rounded-lg text-[12px] text-rose-600 hover:bg-rose-50">ยกเลิกผูก</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
        </section>
        <LineTestBox />
      </div>

      <ConfirmDialog open={!!unlink} onClose={() => setUnlink(null)} onConfirm={() => void doUnlink()} loading={busy} variant="danger"
        title="ยกเลิกผูก LINE?" confirmText="ยกเลิกผูก"
        message={`${unlink?.name ?? ""} จะสั่งงานผ่าน LINE ไม่ได้ทันที · ย้อนกลับเองไม่ได้ — ถ้าจะใช้อีก เจ้าตัวต้องผูกใหม่ที่เมนูโปรไฟล์ (ลงประวัติว่าใครยกเลิก)`} />
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "ok" | "warn" }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2.5">
      <div className="text-[12px] text-slate-500">{label}</div>
      <div className={`text-[15px] font-medium ${tone === "ok" ? "text-emerald-700" : tone === "warn" ? "text-amber-700" : "text-slate-800"}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-400 truncate">{sub}</div>}
    </div>
  );
}

/* ─────────── ลองพิมพ์แบบ LINE (วาดข้อความ/การ์ดที่บอทจะตอบ) ─────────── */

type Node = Record<string, unknown>;
const arr = (v: unknown): Node[] => (Array.isArray(v) ? (v as Node[]) : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");

function LineTestBox() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ said: string; messages: Node[]; error?: string } | null>(null);
  const run = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    try {
      const r = await apiFetch("/api/voice-assistant/line-preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: t }) });
      const j = await r.json().catch(() => ({}));
      setRes(r.ok ? { said: t, messages: arr(j.messages) } : { said: t, messages: [], error: j.error || "ลองไม่สำเร็จ" });
    } catch { setRes({ said: t, messages: [], error: "เชื่อมต่อไม่ได้" }); }
    finally { setBusy(false); }
  };
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="text-[13px] font-medium text-slate-800">ลองพิมพ์แบบ LINE</div>
      <p className="text-[12px] text-slate-500 mb-2">ดูว่าบอทจะตอบอะไร · ไม่ส่งเข้า LINE จริง · ใช้สิทธิ์ของบัญชีคุณ · เสียค่า AI เท่าคำสั่งจริง 1 ครั้ง</p>
      <div className="flex gap-1.5">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={VOICE_LIMITS.textChars} placeholder="Ma tote ลงร้านไหนแล้ว"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void run(); } }}
          className="flex-1 min-w-0 h-9 rounded-lg border border-slate-200 px-2.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-indigo-200" />
        <button type="button" onClick={() => void run()} disabled={busy || !text.trim()} className="h-9 px-3 rounded-lg bg-indigo-600 text-white text-[13px] hover:bg-indigo-500 disabled:opacity-50">{busy ? "กำลังคิด…" : "ลอง"}</button>
      </div>
      {res && (
        <div className="mt-3 rounded-xl bg-slate-100 p-2.5 space-y-2">
          <div className="flex justify-end"><span className="rounded-2xl rounded-br-md bg-emerald-500 text-white px-3 py-1.5 text-[13px] max-w-[85%]">{res.said}</span></div>
          {res.error ? <div className="text-[12px] text-rose-600">{res.error}</div> : res.messages.map((m, i) => <LineBubble key={i} m={m} />)}
        </div>
      )}
    </section>
  );
}

function LineBubble({ m }: { m: Node }) {
  const quick = arr((m.quickReply as Node | undefined)?.items).map((it) => str((it.action as Node | undefined)?.label));
  const chips = quick.length > 0 && (
    <div className="flex flex-wrap gap-1.5">{quick.map((q, i) => <span key={i} className="rounded-full border border-indigo-300 bg-white px-2.5 py-0.5 text-[12px] text-indigo-700">{q}</span>)}</div>
  );
  if (m.type === "text") return <div className="space-y-1.5"><div className="w-fit max-w-[85%] whitespace-pre-line rounded-2xl rounded-bl-md bg-white px-3 py-1.5 text-[13px] text-slate-800">{str(m.text)}</div>{chips}</div>;
  const bubble = (m.contents ?? {}) as Node;
  const body = arr((bubble.body as Node | undefined)?.contents);
  const footer = arr((bubble.footer as Node | undefined)?.contents);
  return (
    <div className="space-y-1.5">
      <div className="w-[260px] max-w-full rounded-xl bg-white border border-slate-200 overflow-hidden text-[12px]">
        <div className="p-2.5 space-y-1">
          {body.map((n, i) => {
            if (n.type === "text") return <div key={i} className={str(n.weight) === "bold" ? "text-[13px] font-medium text-slate-800" : "text-slate-500"}>{str(n.text)}</div>;
            if (n.type === "separator") return <div key={i} className="border-t border-slate-100" />;
            const kids = arr(n.contents);
            if (n.layout === "horizontal") return <div key={i} className="flex justify-between gap-2"><span className="text-slate-500">{str(kids[0]?.text)}</span><span className="text-slate-800 text-right">{str(kids[1]?.text)}</span></div>;
            const uri = str((n.action as Node | undefined)?.uri);
            return <a key={i} href={uri || undefined} target="_blank" rel="noreferrer" className="block py-0.5"><span className="block text-indigo-700 font-medium">{str(kids[0]?.text)}</span>{kids[1] && <span className="block text-slate-400">{str(kids[1].text)}</span>}</a>;
          })}
        </div>
        {footer.map((b, i) => {
          const a = (b.action ?? {}) as Node;
          return <a key={i} href={str(a.uri) || undefined} target="_blank" rel="noreferrer" className={`block border-t border-slate-100 px-2 py-1.5 text-center ${str(b.style) === "primary" ? "text-emerald-700 font-medium" : "text-indigo-700"}`}>{str(a.label)}</a>;
        })}
      </div>
      {chips}
    </div>
  );
}
