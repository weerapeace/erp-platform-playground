"use client";

/**
 * 🧠 แท็บ ความจำ ของหน้า ผู้ช่วยของฉัน (รอบ 8 ความจำกลาง · เจ้าของเลือก 2026-12-07 หน้าตาตามตัวอย่าง + ข้อเสนอ 1-4)
 *   เพิ่ม: ข้อความ · หมวด (ให้ระบบเดาได้) · แบรนด์ · ของฉัน/ทั้งทีม → ด่านกลางเดียว lib/assistant-memory-server checkMemory
 *     ข้อมูลอ่อนไหว / ข้อความที่สั่งให้ข้ามการยืนยัน = แจ้งเหตุผลในกล่องทันที (ไม่บันทึก)
 *     คล้าย/ขัดกับเรื่องเดิม = เลือก "แก้อันเดิมเป็นข้อความใหม่" (replace_id) หรือ "เพิ่มเป็นเรื่องใหม่" (add_anyway)
 *   ค้น · สถานะ (ใช้อยู่ / ปิดไว้ / รอลบ 24 ชม.) · ชิปหมวดพร้อมจำนวน (มือถือเลื่อนข้าง)
 *   แถว: แก้ (ข้อความ หมวด แบรนด์ ขอบเขต) · ปิดไว้/เปิดใช้ · ประวัติ (ย้อนเป็นข้อความเดิมได้) · ลบ (= ลืม: ซ่อนทันที ลบจริงใน 24 ชม. · ย้อนได้)
 *   มุมมองรอลบ: ย้อน · ลบจริงเดี๋ยวนี้ (ยืนยัน) · มือถือรวมปุ่มไว้ในเมนู ⋯
 *   ทุกการเปลี่ยนลงประวัติ (ใคร · ช่องทางไหน · เมื่อไร) ฝั่งเซิร์ฟเวอร์ · คู่มือ docs/assistant-memory.md
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { SaveButton } from "@/components/save-button";
import { BrandSelect } from "@/components/brand-select";
import { EmptyState, LoadingState } from "@/components/state-views";
import {
  canEditTeam, MEMORY_CATEGORIES, MEMORY_LIMITS, MEMORY_SOURCE_LABEL, memoryState, purgeAt,
  type AssistantMemory, type AssistantPrefs, type MemoryCategory, type MemoryHistoryRow, type MemoryPerms, type MemoryScope,
} from "@/lib/assistant-memory";
import { HistoryList } from "@/components/assistant/history-tab";

type ToastApi = ReturnType<typeof useToast>;
export type BrandOpt = { id: string; name: string };
export type MemoryUpdater = (fn: (list: AssistantMemory[]) => AssistantMemory[]) => void;
type Status = "active" | "disabled" | "forgotten";
type Draft = { text: string; category: MemoryCategory | ""; brand: string; scope: MemoryScope };
type Candidate = AssistantMemory & { match: "duplicate" | "conflict" | "similar"; score: number };
type Problem = { kind: "refused"; message: string } | { kind: "similar"; message: string; candidates: Candidate[] };
type Replaced = { id: string; text: string; category: MemoryCategory; brand_id: string | null; scope: MemoryScope };

const json = (body: unknown) => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)}`;
};
const catInfo = (c: MemoryCategory) => MEMORY_CATEGORIES.find((x) => x.key === c) ?? MEMORY_CATEGORIES[MEMORY_CATEGORIES.length - 1];
const hoursLeft = (m: AssistantMemory) => {
  const p = purgeAt(m);
  return p ? Math.max(1, Math.ceil((Date.parse(p) - Date.now()) / 3600_000)) : 0;
};
const MATCH_LABEL: Record<Candidate["match"], string> = { duplicate: "ซ้ำ", conflict: "อาจขัดกัน", similar: "คล้ายกัน" };
const STATUS_OPTS: { key: Status; label: string }[] = [
  { key: "active", label: "ใช้อยู่" }, { key: "disabled", label: "ปิดไว้" }, { key: "forgotten", label: "รอลบ (24 ชม.)" },
];
const EMPTY_DRAFT: Draft = { text: "", category: "", brand: "", scope: "mine" };

async function readJson(r: Response) { return (await r.json().catch(() => ({}))) as Record<string, unknown>; }

export function MemoryTab({ memories, prefs, perms, brands, onChange, toast }: {
  memories: AssistantMemory[]; prefs: AssistantPrefs; perms: MemoryPerms; brands: BrandOpt[]; onChange: MemoryUpdater; toast: ToastApi;
}) {
  const canTeamAny = perms.manage || perms.content;
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<Status>("active");
  const [cat, setCat] = useState<MemoryCategory | "all">("all");
  const [forgotten, setForgotten] = useState<AssistantMemory[] | null>(null);
  const [editing, setEditing] = useState<(Draft & { id: string }) | null>(null);
  const [openHistory, setOpenHistory] = useState<string | null>(null);
  const [purge, setPurge] = useState<AssistantMemory | null>(null);
  const [busy, setBusy] = useState(false);

  // มุมมองรอลบ: โหลดเมื่อเลือก (ไม่อยู่ในข้อมูลหน้า)
  useEffect(() => {
    if (status !== "forgotten") return;
    let off = false;
    setForgotten(null);
    void apiFetch("/api/assistant/memories?status=forgotten").then(readJson).then((j) => { if (!off) setForgotten((j.data ?? []) as AssistantMemory[]); });
    return () => { off = true; };
  }, [status]);

  const base = status === "forgotten" ? (forgotten ?? []) : memories.filter((m) => memoryState(m) === status);
  const counts = useMemo(() => {
    const c: Partial<Record<MemoryCategory, number>> = {};
    for (const m of base) c[m.category] = (c[m.category] ?? 0) + 1;
    return c;
  }, [base]);
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return base.filter((m) => (cat === "all" || m.category === cat)
      && words.every((w) => `${m.text} ${m.brand_name ?? ""}`.toLowerCase().includes(w)));
  }, [base, q, cat]);

  const canEdit = (m: AssistantMemory) => m.scope === "mine" || canEditTeam(m.category, perms);
  const teamAllowed = (c: MemoryCategory | "") => (c ? canEditTeam(c, perms) : canTeamAny);
  const replaceInList = (m: AssistantMemory) => onChange((list) => list.map((x) => (x.id === m.id ? m : x)));
  const patch = async (id: string, body: Record<string, unknown>) => {
    const r = await apiFetch(`/api/assistant/memories/${id}`, { method: "PATCH", ...json(body) });
    const j = await readJson(r);
    return { ok: r.ok, data: j.data as AssistantMemory | undefined, error: String(j.error ?? "ทำรายการไม่สำเร็จ") };
  };

  /* เพิ่ม · แก้อันเดิม (replace_id) · เพิ่มแม้คล้าย (add_anyway) */
  const add = async (extra: { replace_id?: string; add_anyway?: boolean } = {}) => {
    if (!draft.text.trim()) { toast.warning("พิมพ์เรื่องที่จะให้จำก่อน"); return; }
    const r = await apiFetch("/api/assistant/memories", {
      method: "POST",
      ...json({ text: draft.text, category: draft.category || undefined, brand: draft.brand || undefined, scope: draft.scope, source: "manual", ...extra }),
    });
    const j = await readJson(r);
    if (!r.ok) {
      if (j.code === "similar") setProblem({ kind: "similar", message: String(j.error ?? ""), candidates: (j.candidates ?? []) as Candidate[] });
      else setProblem({ kind: "refused", message: String(j.error ?? "บันทึกไม่สำเร็จ") });
      return;
    }
    const m = j.data as AssistantMemory;
    const replaced = j.replaced as Replaced | undefined;
    setDraft({ ...EMPTY_DRAFT, scope: draft.scope });
    setProblem(null);
    if (replaced) {
      replaceInList(m);
      toast.undo("แก้อันเดิมเป็นข้อความใหม่แล้ว", async () => {
        const u = await patch(m.id, { text: replaced.text, category: replaced.category, brand: replaced.brand_id ?? "", scope: replaced.scope });
        if (u.ok && u.data) replaceInList(u.data); else toast.error(u.error);
      });
    } else {
      onChange((list) => [m, ...list.filter((x) => x.id !== m.id)]);
      toast.undo("จำไว้แล้ว", async () => {
        const u = await patch(m.id, { op: "undo_add" });
        if (u.ok) onChange((list) => list.filter((x) => x.id !== m.id)); else toast.error(u.error);
      });
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    const before = memories.find((x) => x.id === editing.id);
    const u = await patch(editing.id, { text: editing.text, category: editing.category || undefined, brand: editing.brand, scope: editing.scope });
    if (!u.ok || !u.data) { toast.error(u.error); return; }
    replaceInList(u.data);
    setEditing(null);
    if (before) toast.undo("แก้แล้ว", async () => {
      const b = await patch(before.id, { text: before.text, category: before.category, brand: before.brand_id ?? "", scope: before.scope });
      if (b.ok && b.data) replaceInList(b.data); else toast.error(b.error);
    });
  };

  const toggleDisabled = async (m: AssistantMemory) => {
    const off = !m.disabled_at;
    const u = await patch(m.id, { op: off ? "disable" : "enable" });
    if (!u.ok) { toast.error(u.error); return; }
    const next = { ...m, disabled_at: off ? new Date().toISOString() : null };
    replaceInList(next);
    toast.undo(off ? "ปิดไว้แล้ว — ผู้ช่วยจะไม่ใช้เรื่องนี้" : "เปิดใช้แล้ว", async () => {
      const b = await patch(m.id, { op: off ? "enable" : "disable" });
      if (b.ok) replaceInList(m); else toast.error(b.error);
    });
  };

  const forget = async (m: AssistantMemory) => {
    const u = await patch(m.id, { op: "forget" });
    if (!u.ok) { toast.error(u.error); return; }
    onChange((list) => list.filter((x) => x.id !== m.id));
    toast.undo("ลบแล้ว — ผู้ช่วยไม่เห็นแล้ว · ลบจริงใน 24 ชม.", async () => {
      const b = await patch(m.id, { op: "restore" });
      if (b.ok) onChange((list) => [m, ...list.filter((x) => x.id !== m.id)]); else toast.error(b.error);
    });
  };

  const restore = async (m: AssistantMemory) => {
    const u = await patch(m.id, { op: "restore" });
    if (!u.ok) { toast.error(u.error); return; }
    setForgotten((f) => (f ?? []).filter((x) => x.id !== m.id));
    onChange((list) => [{ ...m, archived_at: null }, ...list.filter((x) => x.id !== m.id)]);
    toast.success("ย้อนแล้ว — ผู้ช่วยใช้เรื่องนี้ได้อีกครั้ง");
  };

  const doPurge = async () => {
    if (!purge) return;
    setBusy(true);
    try {
      const r = await apiFetch(`/api/assistant/memories/${purge.id}`, { method: "DELETE" });
      const j = await readJson(r);
      if (!r.ok) { toast.error(String(j.error ?? "ลบไม่สำเร็จ")); return; }
      setForgotten((f) => (f ?? []).filter((x) => x.id !== purge.id));
      toast.success("ลบจริงแล้ว (ล้างข้อความในประวัติด้วย)");
    } finally { setBusy(false); setPurge(null); }
  };

  /* ย้อนเป็นข้อความ/หมวด/แบรนด์เดิม จากแถวประวัติ "แก้" */
  const revertTo = async (m: AssistantMemory, h: MemoryHistoryRow) => {
    const body: Record<string, unknown> = {};
    for (const c of h.changes) {
      if (c.field === "text" && typeof c.old === "string") body.text = c.old;
      if (c.field === "category" && typeof c.old === "string") body.category = c.old;
      if (c.field === "brand_id") body.brand = typeof c.old === "string" ? c.old : "";
      if (c.field === "scope" && (c.old === "mine" || c.old === "team")) body.scope = c.old;
    }
    if (!Object.keys(body).length) return;
    const u = await patch(m.id, body);
    if (!u.ok || !u.data) { toast.error(u.error); return; }
    replaceInList(u.data);
    setOpenHistory(null);
    toast.undo("ย้อนเป็นข้อความเดิมแล้ว", async () => {
      const b = await patch(m.id, { text: m.text, category: m.category, brand: m.brand_id ?? "", scope: m.scope });
      if (b.ok && b.data) replaceInList(b.data); else toast.error(b.error);
    });
  };

  const startEdit = (m: AssistantMemory) => setEditing({ id: m.id, text: m.text, category: m.category, brand: m.brand_id ?? "", scope: m.scope });

  return (
    <div className="space-y-3">
      {!prefs.remember && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          ปิดการจำไว้อยู่ — ผู้ช่วยจะไม่จดเพิ่มและไม่ใช้ความจำส่วนตัวของคุณ (ความจำทีมยังใช้) · เปิดได้ที่แท็บ ตั้งค่า
        </div>
      )}

      {/* ── ให้จำเรื่องใหม่ ── */}
      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="mb-1 text-sm font-medium text-slate-800">ให้จำเรื่องใหม่</div>
        <p className="mb-2 text-xs text-slate-500">หรือบอก Claude · ChatGPT · Codex · ไมค์ใน ERP · LINE ว่า &quot;จำไว้ว่า…&quot; — ทุกช่องทางใช้ความจำชุดเดียวกัน</p>
        <textarea value={draft.text} rows={2} maxLength={MEMORY_LIMITS.chars} placeholder="เช่น โพสต์ JEAN10 ห้ามใช้คำว่า ถูกที่สุด"
          onChange={(e) => { setDraft({ ...draft, text: e.target.value }); if (problem) setProblem(null); }}
          className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <div className="mt-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <select value={draft.category} aria-label="หมวด" onChange={(e) => {
            const c = e.target.value as MemoryCategory | "";
            setDraft({ ...draft, category: c, scope: draft.scope === "team" && !teamAllowed(c) ? "mine" : draft.scope });
          }} className="h-9 rounded-lg border border-slate-200 px-2 text-sm">
            <option value="">หมวด: ให้ระบบเดา</option>
            {MEMORY_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.th}</option>)}
          </select>
          <BrandSelect brands={brands} value={draft.brand} onChange={(id) => setDraft({ ...draft, brand: id })} emptyLabel="ทุกแบรนด์" className="h-9 text-sm" />
          {canTeamAny && (
            <select value={draft.scope} aria-label="ใครเห็น" onChange={(e) => setDraft({ ...draft, scope: e.target.value as MemoryScope })} className="h-9 rounded-lg border border-slate-200 px-2 text-sm">
              <option value="mine">ของฉัน</option>
              <option value="team" disabled={!teamAllowed(draft.category)}>ทั้งทีม</option>
            </select>
          )}
          <div className="col-span-2 sm:col-span-1 sm:ml-auto">
            <SaveButton onSave={() => add()} label="จำไว้" shortcut={false} block />
          </div>
        </div>
        {draft.category && <div className="mt-1.5 text-[11px] text-slate-400">{catInfo(draft.category).hint}</div>}

        {problem?.kind === "refused" && (
          <div role="alert" className="mt-2 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
            <Icon value="i:shield-lock" className="mt-0.5 shrink-0" /> <span className="[overflow-wrap:anywhere]">{problem.message}</span>
          </div>
        )}
        {problem?.kind === "similar" && (
          <div role="alert" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <div className="flex items-start gap-2"><Icon value="i:alert-triangle" className="mt-0.5 shrink-0" /> <span className="[overflow-wrap:anywhere]">{problem.message}</span></div>
            <ul className="mt-2 space-y-1.5">
              {problem.candidates.map((c) => (
                <li key={c.id} className="flex flex-col gap-1.5 rounded-md bg-white/70 px-2 py-1.5 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <span className={`mr-1.5 rounded-full px-1.5 py-0.5 text-[11px] ${c.match === "conflict" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800"}`}>{MATCH_LABEL[c.match]}</span>
                    <span className="[overflow-wrap:anywhere]">{c.text}</span>
                  </div>
                  {canEdit(c) && (
                    <button type="button" onClick={() => void add({ replace_id: c.id })} className="h-8 shrink-0 rounded-md border border-amber-300 bg-white px-2 text-xs text-amber-900">
                      <Icon value="i:pencil" /> แก้อันเดิมเป็นข้อความใหม่
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => void add({ add_anyway: true })} className="h-8 rounded-md bg-amber-600 px-3 text-xs text-white"><Icon value="i:plus" /> เพิ่มเป็นเรื่องใหม่</button>
              <button type="button" onClick={() => setProblem(null)} className="h-8 rounded-md border border-amber-300 px-3 text-xs">ยกเลิก</button>
            </div>
          </div>
        )}
      </section>

      {/* ── ค้น · สถานะ · หมวด ── */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Icon value="i:search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นความจำ (ข้อความ · แบรนด์)" className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-3 text-sm" />
        </div>
        <select value={status} aria-label="สถานะ" onChange={(e) => { setStatus(e.target.value as Status); setEditing(null); setOpenHistory(null); }} className="h-9 rounded-lg border border-slate-200 px-2 text-sm">
          {STATUS_OPTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </div>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
        <button type="button" onClick={() => setCat("all")} className={chipCls(cat === "all")}>ทั้งหมด <span className="opacity-60">{base.length}</span></button>
        {MEMORY_CATEGORIES.map((c) => (
          <button key={c.key} type="button" onClick={() => setCat(c.key)} className={chipCls(cat === c.key)}>
            <Icon value={c.icon} /> {c.th} <span className="opacity-60">{counts[c.key] ?? 0}</span>
          </button>
        ))}
      </div>
      {status === "forgotten" && (
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">เรื่องที่สั่งลืม/ลบ ผู้ช่วยทุกช่องทางไม่เห็นแล้ว · ย้อนได้ภายใน 24 ชม. หลังจากนั้นระบบลบจริงพร้อมล้างข้อความในประวัติ และจะไม่จำเรื่องเดิมกลับเอง</div>
      )}

      {/* ── รายการ ── */}
      {status === "forgotten" && !forgotten ? <LoadingState rows={3} /> : shown.length === 0 ? (
        <EmptyState icon={<Icon value={status === "forgotten" ? "i:trash" : "i:bulb"} />}
          title={q || cat !== "all" ? "ไม่เจอความจำที่ตรงตัวกรอง" : status === "forgotten" ? "ไม่มีเรื่องที่รอลบ" : status === "disabled" ? "ไม่มีเรื่องที่ปิดไว้" : "ยังไม่มีความจำ"}
          hint={!q && cat === "all" && status === "active" ? "พูดว่า \"จำไว้ว่า…\" กับผู้ช่วย หรือพิมพ์ด้านบน" : undefined}
          onClearFilters={q || cat !== "all" ? () => { setQ(""); setCat("all"); } : undefined} />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {shown.map((m) => {
            const info = catInfo(m.category);
            const isEditing = editing?.id === m.id;
            const actions: { key: string; icon: string; label: string; run: () => void; danger?: boolean }[] = !canEdit(m) ? [] : status === "forgotten"
              ? [
                  { key: "restore", icon: "i:arrow-back-up", label: "ย้อน", run: () => void restore(m) },
                  { key: "purge", icon: "i:trash-x", label: "ลบจริงเดี๋ยวนี้", run: () => setPurge(m), danger: true },
                ]
              : [
                  { key: "edit", icon: "i:pencil", label: "แก้", run: () => startEdit(m) },
                  { key: "toggle", icon: m.disabled_at ? "i:eye" : "i:eye-off", label: m.disabled_at ? "เปิดใช้" : "ปิดไว้", run: () => void toggleDisabled(m) },
                  { key: "history", icon: "i:history", label: "ประวัติ", run: () => setOpenHistory(openHistory === m.id ? null : m.id) },
                  { key: "forget", icon: "i:trash", label: "ลบ", run: () => void forget(m), danger: true },
                ];
            return (
              <li key={m.id} className={`px-3 py-2.5 ${m.disabled_at && status !== "forgotten" ? "bg-slate-50/60" : ""}`}>
                <div className="flex items-start gap-3">
                  <Icon value={info.icon} className="mt-0.5 shrink-0 text-slate-400" />
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <EditBox value={editing} brands={brands} canTeam={canTeamAny} teamAllowed={teamAllowed}
                        onChange={setEditing} onCancel={() => setEditing(null)} onSave={saveEdit} />
                    ) : (
                      <div className={`text-sm [overflow-wrap:anywhere] ${m.disabled_at ? "text-slate-500" : "text-slate-800"}`}>{m.text}</div>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span className="rounded-full bg-sky-50 px-2 py-0.5 text-sky-700">{info.th}</span>
                      {m.brand_name && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">{m.brand_name}</span>}
                      <span className={`rounded-full px-2 py-0.5 ${m.scope === "team" ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-600"}`}>{m.scope === "team" ? "ทีม" : "ของฉัน"}</span>
                      {m.disabled_at && status !== "forgotten" && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-slate-600">ปิดไว้</span>}
                      {status === "forgotten" && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700">ลบจริงใน {hoursLeft(m)} ชม.</span>}
                      <span>จาก {MEMORY_SOURCE_LABEL[m.source]} · {m.created_by_name ?? "-"} · {fmtDate(m.created_at)}</span>
                      {m.updated_at !== m.created_at && m.updated_by_name && <span>· แก้โดย {m.updated_by_name} {fmtDate(m.updated_at)}</span>}
                    </div>
                  </div>
                  {!isEditing && actions.length > 0 && (<>
                    <div className="hidden shrink-0 gap-1 sm:flex">
                      {actions.map((a) => (
                        <button key={a.key} type="button" onClick={a.run} title={a.label} aria-label={a.label}
                          className={`h-8 rounded-md border px-2 text-xs ${a.danger ? "border-rose-200 text-rose-700" : "border-slate-200 text-slate-600"} ${a.key === "history" && openHistory === m.id ? "bg-slate-100" : ""}`}>
                          <Icon value={a.icon} />{status === "forgotten" ? ` ${a.label}` : null}
                        </button>
                      ))}
                    </div>
                    <div className="shrink-0 sm:hidden">
                      <Popover align="right" panelClassName="w-44 p-1" trigger={(toggle) => (
                        <button type="button" onClick={toggle} aria-label="ตัวเลือก" className="h-8 w-8 rounded-md border border-slate-200 text-slate-600"><Icon value="i:dots-vertical" /></button>
                      )}>
                        {(close) => (
                          <div className="flex flex-col">
                            {actions.map((a) => (
                              <button key={a.key} type="button" onClick={() => { close(); a.run(); }}
                                className={`flex items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-slate-50 ${a.danger ? "text-rose-700" : "text-slate-700"}`}>
                                <Icon value={a.icon} /> {a.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </Popover>
                    </div>
                  </>)}
                </div>
                {openHistory === m.id && <MemoryHistory memory={m} onRevert={(h) => void revertTo(m, h)} />}
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog open={!!purge} onClose={() => { if (!busy) setPurge(null); }} onConfirm={() => void doPurge()} loading={busy}
        title="ลบจริงเดี๋ยวนี้?" message={`"${purge?.text ?? ""}" จะหายถาวร ย้อนไม่ได้ และข้อความในประวัติจะถูกล้างด้วย`} confirmText="ลบจริง" variant="danger" />
    </div>
  );
}

const chipCls = (on: boolean) =>
  `inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${on ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

/* ─────────── กล่องแก้ (ข้อความ · หมวด · แบรนด์ · ขอบเขต) ─────────── */
function EditBox({ value, brands, canTeam, teamAllowed, onChange, onCancel, onSave }: {
  value: Draft & { id: string }; brands: BrandOpt[]; canTeam: boolean; teamAllowed: (c: MemoryCategory | "") => boolean;
  onChange: (v: Draft & { id: string }) => void; onCancel: () => void; onSave: () => Promise<void>;
}) {
  return (
    <div className="space-y-2">
      <textarea autoFocus rows={2} value={value.text} maxLength={MEMORY_LIMITS.chars} onChange={(e) => onChange({ ...value, text: e.target.value })}
        onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }} className="w-full resize-y rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <select value={value.category} aria-label="หมวด" onChange={(e) => {
          const c = e.target.value as MemoryCategory;
          onChange({ ...value, category: c, scope: value.scope === "team" && !teamAllowed(c) ? "mine" : value.scope });
        }} className="h-9 rounded-lg border border-slate-200 px-2 text-sm">
          {MEMORY_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.th}</option>)}
        </select>
        <BrandSelect brands={brands} value={value.brand} onChange={(id) => onChange({ ...value, brand: id })} emptyLabel="ทุกแบรนด์" className="h-9 text-sm" />
        {canTeam && (
          <select value={value.scope} aria-label="ใครเห็น" onChange={(e) => onChange({ ...value, scope: e.target.value as MemoryScope })} className="h-9 rounded-lg border border-slate-200 px-2 text-sm">
            <option value="mine">ของฉัน</option>
            <option value="team" disabled={!teamAllowed(value.category)}>ทั้งทีม</option>
          </select>
        )}
        <div className="col-span-2 flex gap-2 sm:col-span-1">
          <button type="button" onClick={onCancel} className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-sm sm:flex-none">ยกเลิก</button>
          <SaveButton onSave={onSave} size="sm" />
        </div>
      </div>
    </div>
  );
}

/* ─────────── ประวัติของเรื่องเดียว (ย้อนเป็นข้อความเดิมได้) ─────────── */
function MemoryHistory({ memory, onRevert }: { memory: AssistantMemory; onRevert: (h: MemoryHistoryRow) => void }) {
  const [rows, setRows] = useState<MemoryHistoryRow[] | null>(null);
  useEffect(() => {
    let off = false;
    void apiFetch(`/api/assistant/memories/history?id=${memory.id}`).then(readJson).then((j) => { if (!off) setRows((j.data ?? []) as MemoryHistoryRow[]); });
    return () => { off = true; };
  }, [memory.id, memory.updated_at]);
  if (!rows) return <div className="mt-2 pl-7"><LoadingState rows={2} /></div>;
  return (
    <div className="mt-2 rounded-lg border border-slate-100 bg-slate-50 p-2 sm:ml-7">
      <HistoryList rows={rows} compact canRevert={(h) => h.action === "update" && h.changes.some((c) => ["text", "category", "brand_id", "scope"].includes(c.field))} onRevert={onRevert} />
    </div>
  );
}
