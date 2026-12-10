"use client";

/**
 * 🧰 แท็บ "เครื่องมือ" ของหน้าตั้งค่า MCP (/admin/mcp) — ดูเครื่องมือ MCP ทุกตัว + แอดมินปิด/เปิดรายตัว
 *   <AiConnectToolsPanel />   (ไม่รับ props · โหลดเองจาก /api/ai-connect/tools · ต้องมีสิทธิ์ ai_connect.manage)
 *
 * - รายการอ่านจากโค้ดจริง (ALL_TOOLS) ทุกครั้ง ไม่จดมือ · กลุ่ม อ่าน / ร่าง / เขียนจริง = lib/mcp/tool-access
 * - ปิดแล้ว: ทุกแอป AI เรียกไม่ได้ (ประตู /api/mcp ตอบ blocked_by_admin) + ไม่โผล่ในรายการเครื่องมือของ AI
 * - ปิด/เปิด = มีผลทันที + toast ย้อนกลับ · ปุ่ม "เปิดกลับทั้งหมด" ถามยืนยันก่อน · whoami ปิดไม่ได้
 * - ทุกการเปลี่ยนลง audit (ai_connect.tools · changes) · docs/ai-connect.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ToneChip } from "@/components/tone-chip";
import { ToggleSwitch } from "@/components/toggle-switch";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import type { Tone } from "@/lib/tone";
import type { McpToolRow } from "@/app/api/ai-connect/tools/route";

type Filter = "all" | "read" | "draft" | "write" | "off";
const ACCESS_META: Record<McpToolRow["access"], { label: string; tone: Tone; hint: string }> = {
  read: { label: "อ่าน", tone: "info", hint: "ดูข้อมูลอย่างเดียว ไม่เปลี่ยนอะไร" },
  draft: { label: "ร่าง", tone: "warning", hint: "บันทึกเป็นร่าง ต้องมีคนตรวจ/กดต่อใน ERP ก่อนมีผล" },
  write: { label: "เขียนจริง", tone: "danger", hint: "เปลี่ยนข้อมูลจริง หรือส่งออกนอก ERP" },
};
const URL = "/api/ai-connect/tools";

async function call(init?: RequestInit): Promise<{ tools?: McpToolRow[]; disabled: string[] }> {
  const r = await apiFetch(URL, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || (r.status === 403 ? "ต้องมีสิทธิ์จัดการการเชื่อมต่อ AI" : "โหลดไม่สำเร็จ"));
  return j.data;
}

export function AiConnectToolsPanel() {
  const toast = useToast();
  const [tools, setTools] = useState<McpToolRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [askEnableAll, setAskEnableAll] = useState(false);

  const load = useCallback(async () => {
    setRetrying(true);
    try { const d = await call(); setTools(d.tools ?? []); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
    finally { setRetrying(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  /** ใช้รายการปิดชุดใหม่กับหน้าจอ (จากคำตอบเซิร์ฟเวอร์) */
  const applyDisabled = useCallback((disabled: string[]) => {
    const off = new Set(disabled);
    setTools((cur) => cur?.map((t) => ({ ...t, disabled: off.has(t.name) })) ?? cur);
  }, []);

  /** ตั้งรายการทั้งชุด (ใช้ตอนย้อนกลับ / เปิดกลับทั้งหมด) */
  const setAll = useCallback(async (disabled: string[]) => {
    const d = await call({ method: "PATCH", body: JSON.stringify({ disabled }) });
    applyDisabled(d.disabled);
    return d.disabled;
  }, [applyDisabled]);

  const toggle = useCallback(async (t: McpToolRow, turnOff: boolean) => {
    if (t.locked || busy) return;
    const before = (tools ?? []).filter((x) => x.disabled).map((x) => x.name);
    setBusy(t.name);
    applyDisabled(turnOff ? [...before, t.name] : before.filter((n) => n !== t.name));   // เห็นผลทันที
    try {
      const d = await call({ method: "PATCH", body: JSON.stringify({ tool: t.name, disabled: turnOff }) });
      applyDisabled(d.disabled);
      toast.undo(turnOff ? `ปิด "${t.label}" แล้ว — AI ทุกแอปใช้ไม่ได้` : `เปิด "${t.label}" แล้ว`, async () => {
        try { await setAll(before); toast.success("ย้อนกลับแล้ว"); }
        catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
      });
    } catch (e) {
      applyDisabled(before);
      toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ ลองใหม่");
    } finally { setBusy(null); }
  }, [tools, busy, applyDisabled, setAll, toast]);

  const enableAll = useCallback(async () => {
    const before = (tools ?? []).filter((x) => x.disabled).map((x) => x.name);
    setBusy("*");
    try {
      await setAll([]);
      setAskEnableAll(false);
      toast.undo(`เปิดกลับทั้งหมด ${before.length} ตัวแล้ว`, async () => {
        try { await setAll(before); toast.success("ย้อนกลับแล้ว"); }
        catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ ลองใหม่"); }
    finally { setBusy(null); }
  }, [tools, setAll, toast]);

  const counts = useMemo(() => {
    const c = { all: 0, read: 0, draft: 0, write: 0, off: 0 };
    for (const t of tools ?? []) { c.all++; c[t.access]++; if (t.disabled) c.off++; }
    return c;
  }, [tools]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (tools ?? []).filter((t) =>
      (filter === "all" || (filter === "off" ? t.disabled : t.access === filter)) &&
      (!s || [t.name, t.label, t.title, t.example].some((v) => v.toLowerCase().includes(s))));
  }, [tools, filter, q]);

  if (error && !tools) return <ErrorState title="โหลดรายการเครื่องมือไม่สำเร็จ" hint={error} onRetry={load} retrying={retrying} />;
  if (!tools) return <LoadingState label="กำลังโหลดรายการเครื่องมือ..." />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 text-sm text-slate-600">
          <div className="font-medium text-slate-800">เครื่องมือที่ AI ใช้กับ ERP ได้ {counts.all} ตัว</div>
          <div className="text-xs text-slate-500">
            ปิดตัวไหน = ทุกแอป AI (Claude · ChatGPT · Codex ฯลฯ) ใช้ตัวนั้นไม่ได้ทันที และไม่เห็นในรายการ · เปิดกลับได้ตลอด
          </div>
        </div>
        {counts.off > 0 && (
          <button type="button" onClick={() => setAskEnableAll(true)} disabled={!!busy}
            className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            เปิดกลับทั้งหมด ({counts.off})
          </button>
        )}
      </div>

      <ScrollTabs
        activeKey={filter}
        onChange={(k) => setFilter(k as Filter)}
        ariaLabel="กรองตามกลุ่ม"
        items={[
          { key: "all", label: "ทั้งหมด", count: counts.all },
          { key: "read", label: "อ่าน", count: counts.read, title: ACCESS_META.read.hint },
          { key: "draft", label: "ร่าง", count: counts.draft, title: ACCESS_META.draft.hint },
          { key: "write", label: "เขียนจริง", count: counts.write, title: ACCESS_META.write.hint },
          { key: "off", label: "ปิดอยู่", count: counts.off },
        ]}
      />

      <div className="relative">
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" size={14} /></span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อเครื่องมือ หรือคำอธิบาย เช่น ราคา · ลงร้าน · งาน"
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-8 text-sm outline-none focus:border-blue-400" />
        {q && (
          <button type="button" onClick={() => setQ("")} aria-label="ล้างคำค้น"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"><Icon name="x" size={14} /></button>
        )}
      </div>

      {shown.length === 0 ? (
        <EmptyState icon="search" title="ไม่พบเครื่องมือ" hint="ลองเปลี่ยนคำค้น หรือเลือกกลุ่ม ทั้งหมด"
          onClearFilters={q || filter !== "all" ? () => { setQ(""); setFilter("all"); } : undefined} />
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {shown.map((t) => {
            const meta = ACCESS_META[t.access];
            return (
              <li key={t.name} className={`flex items-start gap-3 px-3 py-2.5 ${t.disabled ? "bg-slate-50" : ""}`}>
                <div className={`min-w-0 flex-1 ${t.disabled ? "opacity-60" : ""}`}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium text-slate-800">{t.label}</span>
                    <ToneChip tone={meta.tone} size="xs" title={t.draftReason ?? meta.hint}>{meta.label}</ToneChip>
                    {t.hasReadOps && <ToneChip tone="info" size="xs" title="มีโหมดดูอย่างเดียว ที่แอประดับจำกัดยังใช้ได้">มีโหมดดู</ToneChip>}
                    {t.disabled && <ToneChip tone="neutral" size="xs">ปิดอยู่</ToneChip>}
                    {t.locked && <ToneChip tone="neutral" size="xs" title="AI ต้องเรียกตัวนี้ก่อนทุกแชต">จำเป็น · ปิดไม่ได้</ToneChip>}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                    <code className="rounded bg-slate-100 px-1 text-slate-600">{t.name}</code>
                    {t.title !== t.label && <span className="truncate">{t.title}</span>}
                  </div>
                  {(t.example || t.blockedFor.length > 0) && (
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {t.example && <span>เช่น “{t.example}”</span>}
                      {t.example && t.blockedFor.length > 0 && <span> · </span>}
                      {t.blockedFor.length > 0 && <span title="ตั้งที่แท็บ แอป AI">ระดับแอปตอนนี้ใช้ไม่ได้: {t.blockedFor.join(", ")}</span>}
                    </div>
                  )}
                </div>
                <div className="shrink-0 pt-0.5">
                  <ToggleSwitch on={!t.disabled} onChange={(v) => void toggle(t, !v)} disabled={t.locked || !!busy}
                    title={t.locked ? "ปิดไม่ได้" : t.disabled ? "กดเพื่อเปิดให้ AI ใช้" : "กดเพื่อปิด"} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={askEnableAll}
        onClose={() => setAskEnableAll(false)}
        onConfirm={() => void enableAll()}
        loading={busy === "*"}
        title="เปิดกลับทั้งหมด?"
        message={`เครื่องมือที่ปิดอยู่ ${counts.off} ตัวจะกลับมาให้ AI ใช้ได้ทันที (ย้อนกลับได้จากแจ้งเตือนมุมจอ)`}
        confirmText="เปิดกลับทั้งหมด"
      />
    </div>
  );
}
