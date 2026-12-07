"use client";

/**
 * 🔑 แอป AI ที่เชื่อมต่อ (ล็อกอินด้วยบัญชี ERP · OAuth) — ส่วนหนึ่งของหน้า /account/ai-connect
 *   • วิธีเพิ่ม: แอป Claude (เว็บ/Desktop → ใช้บนมือถือได้) · ChatGPT (เพิ่มจากเว็บ · เมนู Plugins · เจ้าของเลือก 2026-12-06 ข้อ 1-3) · Claude Code · Codex — ไม่ต้องคัดลอกรหัส
 *   • ป้าย "ตอนนี้ ChatGPT: อ่าน + ร่าง (ผู้ดูแลตั้ง)" ในแท็บของแอปที่ถูกจำกัด + ในรายการ (เจ้าของเลือก 2026-12-07 ข้อ 3) — ค่าจาก settings.clients
 *   • ป้ายสีแยกแอปในรายการ (ToneChip) · ปุ่มคัดลอกคำทดสอบ · กล่องเตือนแพ็กที่ใช้ได้
 *   • รายการการเชื่อมต่อ: แก้ชื่อ · สลับ "ดูอย่างเดียว" (มีปุ่มย้อนกลับ) · เพิกถอน (ยืนยันก่อน · ย้อนไม่ได้ ต้องเชื่อมต่อใหม่)
 *   • หลุดเองถ้าไม่ได้ใช้ 90 วัน (refresh_expires_at)
 * API: /api/ai-connect (PATCH name/scope · DELETE) · เอกสาร docs/ai-connect.md
 */
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { CopyButton } from "@/components/copy-button";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { toneClass, type Tone } from "@/lib/tone";
import { AI_CONNECT_CLIENTS, AI_CONNECT_CLIENT_POLICIES, type AiConnectClient, type AiConnectClientPolicy, type AiConnectMode } from "@/lib/ai-connect";

export type ConnRow = {
  id: string; name: string; client: AiConnectClient; scope: "read" | "write";
  last_used_at: string | null; created_at: string; revoked_at: string | null; refresh_expires_at: string | null;
};

const fmt = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const lapsed = (c: ConnRow) => !!c.refresh_expires_at && Date.parse(c.refresh_expires_at) < Date.now();

/** ป้ายสีแยกแอปในรายการการเชื่อมต่อ (ข้อเสนอ 1) */
export const CLIENT_TONE: Record<AiConnectClient, Tone> = { claude_app: "warning", chatgpt: "success", claude_code: "info", codex: "neutral", other: "neutral" };

type Guide = { key: string; client: AiConnectClient; label: string; notice?: string; steps: { note: string; code?: string; copyLabel?: string }[] };
function howTo(url: string): Guide[] {
  return [
    { key: "app", client: "claude_app", label: "แอป Claude (เว็บ · มือถือ)", steps: [
      { note: "1) เปิด claude.ai บนคอม (หรือแอป Claude Desktop) → Settings → Connectors → Add custom connector" },
      { note: "2) ตั้งชื่อ ERP แล้ววางลิงก์นี้ → กด Add", code: url },
      { note: "3) กด Connect → หน้า ERP เด้งขึ้น → ล็อกอิน (ถ้ายังไม่ได้ล็อกอิน) → กด อนุญาต" },
      { note: "4) เพิ่มครั้งเดียว ใช้ในแอป Claude บนมือถือได้เลย (บัญชีเดียวกัน) · ในแชตกดปุ่ม + → เปิด ERP แล้วสั่ง \"ทำรายละเอียดสินค้า LY22\"" },
    ] },
    { key: "chatgpt", client: "chatgpt", label: "ChatGPT", notice: "เพิ่มได้จาก chatgpt.com บนคอมเท่านั้น (เพิ่มแล้วใช้บนมือถือได้) · แพ็กฟรีเพิ่มไม่ได้ · บางแพ็กใช้ได้แค่อ่าน (OpenAI เปลี่ยนเงื่อนไขบ่อย) · แพ็กองค์กรอาจต้องให้แอดมิน ChatGPT เปิดให้ก่อน", steps: [
      { note: "1) เปิด chatgpt.com บนคอม → ตั้งค่า → Plugins (เดิมชื่อ Apps / Connectors) → กด + (ถ้าไม่เห็นปุ่ม + ให้เปิด Developer mode ใน Advanced settings ก่อน)" },
      { note: "2) เลือก Add custom MCP server → ตั้งชื่อ ERP แล้ววางลิงก์นี้ · Authentication = OAuth (ช่อง Client ID / Secret เว้นว่าง)", code: url },
      { note: "3) ติ๊ก I understand and want to continue → Create → หน้า ERP เด้งขึ้น \"ให้ ChatGPT เข้าถึง ERP ของคุณ\" → ล็อกอิน (ถ้ายังไม่ได้) → กด อนุญาต" },
      { note: "4) ในแชตพิมพ์ @ERP แล้ววางคำทดสอบนี้ → ChatGPT ตอบชื่อคุณ = เชื่อมสำเร็จ", code: "@ERP ใครล็อกอินอยู่", copyLabel: "คัดลอกคำทดสอบ" },
    ] },
    { key: "claude_code", client: "claude_code", label: "Claude Code", steps: [
      { note: "1) วางใน PowerShell / Terminal ครั้งเดียว (ไม่ต้องมีรหัส)", code: `claude mcp add --transport http erp ${url} --scope user` },
      { note: "2) เปิด Claude Code พิมพ์ /mcp → เลือก erp → Authenticate → เบราว์เซอร์เปิดหน้า ERP → กด อนุญาต", code: "/mcp" },
    ] },
    { key: "codex", client: "codex", label: "Codex", steps: [
      { note: "1) เพิ่มท้ายไฟล์ ~/.codex/config.toml", code: `[mcp_servers.erp]\nurl = "${url}"` },
      { note: "2) วางใน PowerShell → เบราว์เซอร์เปิดหน้า ERP → กด อนุญาต (Codex รุ่นเก่าที่ยังไม่รองรับ ใช้ \"รหัสส่วนตัว\" ด้านล่างแทน)", code: "codex mcp login erp" },
    ] },
  ];
}

/** ป้ายระดับที่ผู้ดูแลตั้งให้แอปนี้ (โชว์เฉพาะแอปที่ถูกจำกัด) */
function policyText(p: AiConnectClientPolicy | undefined): string | null {
  if (!p || p === "full") return null;
  return AI_CONNECT_CLIENT_POLICIES.find((x) => x.key === p)?.th ?? p;
}

export function ClaudeConnections({ rows, mode, clients, reload }: {
  rows: ConnRow[]; mode: AiConnectMode; clients?: Partial<Record<AiConnectClient, AiConnectClientPolicy>>; reload: () => Promise<void>;
}) {
  const toast = useToast();
  const [tab, setTab] = useState("app");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [revoke, setRevoke] = useState<ConnRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [showOld, setShowOld] = useState(false);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const url = `${origin}/api/mcp`;
  const guides = howTo(url);
  const live = rows.filter((c) => !c.revoked_at && !lapsed(c));
  const old = rows.filter((c) => !!c.revoked_at || lapsed(c));

  const patch = async (body: Record<string, unknown>): Promise<boolean> => {
    const r = await apiFetch("/api/ai-connect", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) { toast.error(j.error || "บันทึกไม่สำเร็จ"); return false; }
    return true;
  };
  const saveName = async () => {
    if (!renaming?.name.trim()) return;
    if (await patch(renaming)) { setRenaming(null); toast.success("แก้ชื่อแล้ว"); await reload(); }
  };
  const setScope = async (c: ConnRow, scope: "read" | "write") => {
    if (!(await patch({ id: c.id, scope }))) return;
    await reload();
    toast.undo(scope === "read" ? `"${c.name}" ดูได้อย่างเดียวแล้ว` : `"${c.name}" บันทึกได้ตามระดับของคุณแล้ว`, async () => {
      if (await patch({ id: c.id, scope: c.scope })) await reload();
    });
  };
  const doRevoke = async () => {
    if (!revoke) return;
    setBusy(true);
    try {
      const r = await apiFetch(`/api/ai-connect?id=${revoke.id}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "เพิกถอนไม่สำเร็จ");
      setRevoke(null); toast.success("เพิกถอนแล้ว — แอปนั้นเรียก ERP ไม่ได้ทันที"); await reload();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Icon value="i:plug" /> แอป AI ที่เชื่อมต่อ</h2>
        <span className="rounded-full bg-violet-50 px-2 py-px text-[11px] text-violet-700">แนะนำ · ล็อกอินด้วยบัญชี ERP ไม่ต้องคัดลอกรหัส</span>
        <span className="ml-auto text-xs text-slate-500">{live.length} รายการ</span>
      </div>

      {mode === "off" ? (
        <p className="mt-2 text-xs text-slate-500">บัญชีนี้ยังไม่ได้เปิดให้ใช้ AI กับ ERP — ขอผู้ดูแลเปิดให้ก่อน</p>
      ) : (
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="flex flex-wrap gap-1.5">
            {guides.map((g) => (
              <button key={g.key} type="button" onClick={() => setTab(g.key)}
                className={`h-7 rounded-md border px-2.5 text-xs ${tab === g.key ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600"}`}>{g.label}</button>
            ))}
          </div>
          {(() => {
            const g = guides.find((x) => x.key === tab);
            const p = g ? clients?.[g.client] : undefined;
            const t = policyText(p);
            if (!g || !t) return null;
            return (
              <p className={`mt-2 rounded-md border px-2.5 py-1.5 text-[11px] ${toneClass(p === "off" ? "danger" : "info", "card")}`}>
                <b>ตอนนี้ {g.label}: {t}</b> (ผู้ดูแลตั้ง) — {AI_CONNECT_CLIENT_POLICIES.find((x) => x.key === p)?.hint}
                {p !== "off" && " · งานที่แก้ข้อมูลจริง (เช่น ส่งขึ้นร้าน · สร้างงาน) ให้ทำในหน้า ERP — AI จะส่งลิงก์ให้"}
              </p>
            );
          })()}
          {guides.find((g) => g.key === tab)?.notice && (
            <p className={`mt-2 rounded-md border px-2.5 py-1.5 text-[11px] ${toneClass("warning", "card")}`}>{guides.find((g) => g.key === tab)?.notice}</p>
          )}
          <ol className="mt-2 space-y-2">
            {guides.find((g) => g.key === tab)?.steps.map((s, i) => (
              <li key={i} className="text-xs text-slate-700">
                <div>{s.note}</div>
                {s.code && (
                  <div className="mt-1 flex items-start gap-2">
                    <pre className="min-w-0 flex-1 overflow-x-auto whitespace-pre-wrap break-all rounded bg-white px-2 py-1.5 font-mono text-[11px] text-slate-800">{s.code}</pre>
                    <CopyButton value={s.code} label={s.copyLabel ?? "คัดลอก"} />
                  </div>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      {live.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500">ยังไม่มีการเชื่อมต่อ — ทำตามขั้นตอนด้านบน แล้วกด อนุญาต ที่หน้า ERP ที่เด้งขึ้นมา</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100">
          {live.map((c) => (
            <li key={c.id} className="flex flex-col gap-1.5 py-2.5 text-sm sm:flex-row sm:items-center sm:gap-3">
              <div className="min-w-0 sm:flex-1">
                {renaming?.id === c.id ? (
                  <div className="flex gap-1.5">
                    <input autoFocus value={renaming.name} maxLength={60} onChange={(e) => setRenaming({ id: c.id, name: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Enter") void saveName(); if (e.key === "Escape") setRenaming(null); }}
                      className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 px-2 text-sm" />
                    <button type="button" onClick={() => void saveName()} className="h-8 rounded-md bg-violet-600 px-3 text-xs text-white">บันทึก</button>
                    <button type="button" onClick={() => setRenaming(null)} className="h-8 rounded-md border border-slate-200 px-3 text-xs">ยกเลิก</button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5 font-medium text-slate-800">
                    {c.name}
                    <span className={`rounded-full px-2 py-px text-[11px] font-normal ${c.scope === "read" ? "bg-slate-100 text-slate-600" : "bg-violet-50 text-violet-700"}`}>
                      {c.scope === "read" ? "ดูอย่างเดียว" : "บันทึกตามระดับ"}
                    </span>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                  <ToneChip tone={CLIENT_TONE[c.client] ?? "neutral"} size="xs">{AI_CONNECT_CLIENTS.find((x) => x.key === c.client)?.label ?? "แอปภายนอก"}</ToneChip>
                  {policyText(clients?.[c.client]) && <ToneChip tone={clients?.[c.client] === "off" ? "danger" : "info"} size="xs">{policyText(clients?.[c.client])} (ผู้ดูแลตั้ง)</ToneChip>}
                  เชื่อม {fmt(c.created_at)} · ใช้ล่าสุด {fmt(c.last_used_at)}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setRenaming({ id: c.id, name: c.name })} className="h-8 rounded-md border border-slate-200 px-2.5 text-xs">แก้ชื่อ</button>
                {mode !== "read" && (
                  <button type="button" onClick={() => void setScope(c, c.scope === "read" ? "write" : "read")} className="h-8 rounded-md border border-slate-200 px-2.5 text-xs">
                    {c.scope === "read" ? "ให้บันทึกได้" : "ดูอย่างเดียว"}
                  </button>
                )}
                <button type="button" onClick={() => setRevoke(c)} className="h-8 rounded-md border border-rose-200 px-2.5 text-xs text-rose-600">เพิกถอน</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[11px] text-slate-500">ทำได้ไม่เกินสิทธิ์ของคุณใน ERP เสมอ · ไม่ได้ใช้ 90 วัน หลุดเอง (กดเชื่อมต่อใหม่ในแอปได้) · เครื่องหาย/สงสัยว่ามีคนใช้แทน ให้เพิกถอนทันที</p>

      {old.length > 0 && (
        <div className="mt-2 text-[11px] text-slate-500">
          <button type="button" onClick={() => setShowOld((v) => !v)} className="hover:underline">การเชื่อมต่อที่เลิกใช้แล้ว ({old.length}) {showOld ? "▲" : "▼"}</button>
          {showOld && (
            <ul className="mt-1 space-y-0.5">
              {old.map((c) => <li key={c.id}>{c.name} · {c.revoked_at ? `เพิกถอน ${fmt(c.revoked_at)}` : "หลุดเพราะไม่ได้ใช้ 90 วัน"}</li>)}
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
        title={`เพิกถอนการเชื่อมต่อ "${revoke?.name ?? ""}"?`}
        message="แอปนั้นจะเรียก ERP ไม่ได้ทันที (ย้อนไม่ได้ — ถ้าจะใช้ต่อให้กด Connect ในแอปอีกครั้ง) · งานที่บันทึกไปแล้วไม่หาย"
        confirmText="เพิกถอน"
      />
    </section>
  );
}
