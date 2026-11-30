"use client";

/**
 * 🧩 งานที่ Claude ทำได้ (แท็บในหน้า /account/ai-connect) — เจ้าของเลือก 2026-11-30 แบบ A + ข้อเสนอ 1 2 3 4 6
 *   ซ้าย (มือถือ = แถบเลื่อน): รายการงาน + เพิ่มงาน + ถังขยะ · ขวา: ตั้งชื่อ/คำสั่งลัด/Theme + ทุกช่องกดสลับ เขียนให้ → ถามก่อน → ไม่แตะ
 *   + ช่องที่มีค่าอยู่แล้ว (เติมเฉพาะช่องว่าง / ถามก่อนทับ / เขียนทับได้) + ตั้งต่างตามแบรนด์/ประเภทสินค้า
 *   แก้ได้ทุกช่อง · บันทึกแล้วย้อนได้ (แจ้งผลมุมจอ + ประวัติ 20 ครั้ง) · ลบ = ลงถังขยะ กู้คืนได้ · ลบถาวรจากถังขยะเท่านั้น
 *   ดูได้ทุกคน · แก้ได้เฉพาะ ai_connect.manage · API /api/ai-connect/jobs · กติกา lib/ai-connect-jobs
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { Icon } from "@/components/icon";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import {
  JOB_FIELDS, JOB_GROUPS, JOB_OVERWRITES, JOB_STATES, NEXT_STATE, cleanFieldStates, countStates, jobFieldLabel,
  type AiJob, type JobFieldState, type JobInput, type JobOverride,
} from "@/lib/ai-connect-jobs";

type Opt = { id: string; name: string };
type Data = { jobs: AiJob[]; themes: (Opt & { headings: string[] })[]; brands: Opt[]; rules: Opt[]; canManage: boolean };
type HistoryEntry = { at: string; by: string; value: JobInput };

const STATE_TONE: Record<JobFieldState, string> = {
  write: "border-emerald-200 bg-emerald-50 text-emerald-700",
  ask: "border-amber-200 bg-amber-50 text-amber-800",
  skip: "border-slate-200 bg-slate-50 text-slate-400",
};
const stateLabel = (s: JobFieldState) => JOB_STATES.find((x) => x.key === s)!.th;
const toInput = (j: AiJob): JobInput => ({ name: j.name, description: j.description, shortcuts: j.shortcuts, fields: j.fields, overwrite: j.overwrite, theme_id: j.theme_id, overrides: j.overrides });
const blank = (): JobInput => ({ name: "งานใหม่", description: "", shortcuts: [], fields: cleanFieldStates({}, true), overwrite: "empty", theme_id: null, overrides: [] });
const same = (a: JobInput, b: JobInput) => JSON.stringify(a) === JSON.stringify(b);
const fmt = (iso: string) => { const d = new Date(iso); return `${d.getDate()}/${d.getMonth() + 1} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

function StatePill({ state, onClick, disabled, inherit }: { state: JobFieldState | null; onClick?: () => void; disabled?: boolean; inherit?: JobFieldState }) {
  const s = state ?? inherit ?? "skip";
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${state ? STATE_TONE[s] : "border-dashed border-slate-300 bg-white text-slate-400"} ${disabled ? "cursor-default" : "hover:opacity-80"}`}
      title={disabled ? undefined : "กดเพื่อสลับ"}>
      {state ? stateLabel(s) : `ตามงานหลัก (${stateLabel(s)})`}
    </button>
  );
}

/** รายการช่องแบ่งกลุ่ม — ใช้ทั้งงานหลักและตั้งต่างตามแบรนด์/ประเภท (inherit = ค่าของงานหลัก) */
function FieldGroups({ fields, onChange, disabled, inherit }: {
  fields: Record<string, JobFieldState>; onChange: (k: string, v: JobFieldState | null) => void; disabled: boolean; inherit?: Record<string, JobFieldState>;
}) {
  return (
    <div className="space-y-3">
      {JOB_GROUPS.map((g) => {
        const keys = JOB_FIELDS.filter((f) => f.group === g.key).map((f) => f.key);
        const c = countStates({ ...(inherit ?? {}), ...fields }, keys);
        return (
          <div key={g.key}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1 text-xs text-slate-500">
              <span className="font-medium text-slate-700">{g.th}{g.note && <span className="ml-1 font-normal text-slate-400">· {g.note}</span>}</span>
              <span className="flex items-center gap-1">
                <span className="mr-1">{c.write} เขียน · {c.ask} ถาม</span>
                {!disabled && JOB_STATES.map((s) => (
                  <button key={s.key} type="button" onClick={() => keys.forEach((k) => onChange(k, s.key))}
                    className="rounded border border-slate-200 px-1.5 py-px text-[10px] text-slate-500 hover:bg-slate-50" title={`ตั้งทั้งกลุ่มเป็น ${s.th}`}>ทั้งกลุ่ม {s.th}</button>
                ))}
              </span>
            </div>
            <ul>
              {keys.map((k) => {
                const own = fields[k] ?? null;
                const next = () => {
                  if (!inherit) return onChange(k, NEXT_STATE[own ?? "skip"]);
                  // ตั้งต่าง: ตามงานหลัก → เขียน → ถาม → ไม่แตะ → ตามงานหลัก
                  onChange(k, own === null ? "write" : own === "skip" ? null : NEXT_STATE[own]);
                };
                return (
                  <li key={k} className="flex items-center justify-between gap-2 border-b border-slate-50 py-1.5 text-sm">
                    <span className="min-w-0 truncate text-slate-700">{jobFieldLabel(k)}</span>
                    <StatePill state={own} inherit={inherit?.[k]} onClick={next} disabled={disabled} />
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export function AiConnectJobsPanel() {
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [draft, setDraft] = useState<JobInput | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const [pendingSel, setPendingSel] = useState<string | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [purge, setPurge] = useState<AiJob | null>(null);
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [newOv, setNewOv] = useState<{ kind: "brand" | "rule"; target: string }>({ kind: "brand", target: "" });
  const [openOv, setOpenOv] = useState<string | null>(null);

  const load = useCallback(async (keep?: string | null) => {
    setErr(null);
    try {
      const r = await apiFetch("/api/ai-connect/jobs");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "โหลดไม่สำเร็จ");
      const data = j.data as Data;
      setD(data);
      const live = data.jobs.filter((x) => !x.archived_at);
      const pick = live.find((x) => x.id === keep) ?? live[0] ?? null;
      setSelId(pick?.id ?? null);
      setDraft(pick ? toInput(pick) : null);
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const live = useMemo(() => (d?.jobs ?? []).filter((j) => !j.archived_at), [d]);
  const trash = useMemo(() => (d?.jobs ?? []).filter((j) => !!j.archived_at), [d]);
  const sel = live.find((j) => j.id === selId) ?? null;
  const dirty = !!(sel && draft && !same(toInput(sel), draft));
  const can = !!d?.canManage;

  const choose = (id: string) => {
    if (id === selId) return;
    if (dirty) { setPendingSel(id); return; }
    const j = live.find((x) => x.id === id);
    setSelId(id); setDraft(j ? toInput(j) : null); setShowTrash(false);
  };

  const call = async (method: string, body?: unknown, qs = "") => {
    const r = await apiFetch(`/api/ai-connect/jobs${qs}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "ทำรายการไม่สำเร็จ");
    return j.data;
  };

  const save = async () => {
    if (!sel || !draft) return;
    try {
      await call("PUT", { id: sel.id, job: draft });
      await load(sel.id);
      toast.undo(`บันทึกงาน "${draft.name}" แล้ว`, async () => {
        try { await call("PATCH", { id: sel.id, action: "revert", index: 0 }); await load(sel.id); toast.success("ย้อนกลับแล้ว"); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };

  const create = async () => {
    if (dirty) { toast.warning("บันทึกหรือคืนค่างานที่แก้อยู่ก่อน"); return; }
    setBusy(true);
    try {
      const job = await call("POST", { job: blank() }) as AiJob;
      await load(job.id);
      toast.success("เพิ่มงานใหม่แล้ว — ตั้งชื่อและเลือกช่องได้เลย");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  const archive = async () => {
    if (!sel) return;
    setBusy(true);
    try {
      await call("PATCH", { id: sel.id, action: "archive" });
      const id = sel.id; const name = sel.name;
      setConfirmArchive(false);
      await load(null);
      toast.undo(`ย้าย "${name}" ลงถังขยะแล้ว`, async () => { await call("PATCH", { id, action: "restore" }); await load(id); });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  const restore = async (j: AiJob) => {
    try { await call("PATCH", { id: j.id, action: "restore" }); await load(j.id); setShowTrash(false); toast.success(`กู้คืน "${j.name}" แล้ว`); }
    catch (e) { toast.error((e as Error).message); }
  };

  const doPurge = async () => {
    if (!purge) return;
    setBusy(true);
    try { await call("DELETE", undefined, `?id=${purge.id}`); setPurge(null); await load(selId); toast.success("ลบถาวรแล้ว"); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  const move = async (dir: -1 | 1) => {
    if (!sel) return;
    try { await call("PATCH", { id: sel.id, action: "move", dir }); await load(sel.id); } catch (e) { toast.error((e as Error).message); }
  };

  const openHistory = async () => {
    if (!sel) return;
    try { const r = await call("GET", undefined, `?history=${sel.id}`) as { history: HistoryEntry[] }; setHistory(r.history); }
    catch (e) { toast.error((e as Error).message); }
  };
  const revert = async (i: number) => {
    if (!sel) return;
    setBusy(true);
    try { await call("PATCH", { id: sel.id, action: "revert", index: i }); setHistory(null); await load(sel.id); toast.success("ย้อนกลับไปค่านั้นแล้ว (ค่าปัจจุบันเก็บไว้ในประวัติ)"); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  if (err) return <ErrorState title="โหลดงานไม่สำเร็จ" hint={err} onRetry={() => void load(selId)} />;
  if (!d) return <LoadingState rows={6} />;

  const set = (patch: Partial<JobInput>) => setDraft((x) => (x ? { ...x, ...patch } : x));
  const setOv = (id: string, fn: (o: JobOverride) => JobOverride | null) =>
    set({ overrides: (draft?.overrides ?? []).map((o) => (o.id === id ? fn(o) : o)).filter((o): o is JobOverride => !!o) });
  const addOv = () => {
    if (!draft || !newOv.target) return;
    const list = newOv.kind === "brand" ? d.brands : d.rules;
    const t = list.find((x) => x.id === newOv.target);
    if (!t) return;
    if (draft.overrides.some((o) => o.kind === newOv.kind && o.target_id === t.id)) { toast.warning("มีการตั้งต่างของตัวนี้อยู่แล้ว"); return; }
    const id = `${newOv.kind}-${t.id.slice(0, 8)}`;
    set({ overrides: [...draft.overrides, { id, kind: newOv.kind, target_id: t.id, target_name: t.name, fields: {} }] });
    setOpenOv(id); setNewOv({ ...newOv, target: "" });
  };

  const jobList = (
    <>
      {live.map((j) => (
        <button key={j.id} type="button" onClick={() => choose(j.id)}
          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm whitespace-nowrap md:whitespace-normal ${!showTrash && j.id === selId ? "bg-violet-50 font-medium text-violet-700" : "text-slate-700 hover:bg-slate-50"}`}>
          <Icon value="i:sparkles" /> <span className="min-w-0 truncate">{j.name}</span>
          {j.id === selId && dirty && <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" title="ยังไม่บันทึก" />}
        </button>
      ))}
      {can && (
        <button type="button" onClick={() => void create()} disabled={busy}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm whitespace-nowrap text-slate-500 hover:bg-slate-50"><Icon value="i:plus" /> เพิ่มงาน</button>
      )}
      {can && (
        <button type="button" onClick={() => setShowTrash(true)}
          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm whitespace-nowrap ${showTrash ? "bg-slate-100 text-slate-700" : "text-slate-500 hover:bg-slate-50"}`}><Icon value="i:trash" /> ถังขยะ ({trash.length})</button>
      )}
    </>
  );

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Icon value="i:sparkles" /> งานที่ Claude ทำได้</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          พิมพ์ชื่องานหรือคำสั่งลัดในแชต Claude เช่น &quot;ทำรายละเอียด KCPB018&quot; → Claude โชว์กล่องให้ติ๊กช่องตามที่ตั้งไว้ที่นี่ก่อนเริ่ม
          {!can && <span className="ml-1 text-amber-700">· ดูอย่างเดียว (ผู้ดูแลเป็นคนตั้ง)</span>}
        </p>
      </div>
      <div className="md:grid md:grid-cols-[210px_minmax(0,1fr)]">
        {/* รายการงาน: มือถือ = แถบเลื่อนแนวนอน */}
        <nav className="flex gap-1 overflow-x-auto border-b border-slate-100 p-2 md:block md:space-y-0.5 md:overflow-visible md:border-b-0 md:border-r md:bg-slate-50/60">
          {jobList}
        </nav>

        <div className="min-w-0 p-4">
          {showTrash ? (
            trash.length === 0 ? <EmptyState title="ถังขยะว่าง" hint="งานที่ลบจะมาอยู่ที่นี่ กู้คืนได้" /> : (
              <ul className="divide-y divide-slate-100">
                {trash.map((j) => (
                  <li key={j.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate text-slate-700">{j.name}</span>
                    <button type="button" onClick={() => void restore(j)} className="h-8 rounded-md border border-slate-200 px-3 text-xs text-slate-700 hover:bg-slate-50">กู้คืน</button>
                    <button type="button" onClick={() => setPurge(j)} className="h-8 rounded-md border border-rose-200 px-3 text-xs text-rose-700 hover:bg-rose-50">ลบถาวร</button>
                  </li>
                ))}
              </ul>
            )
          ) : !sel || !draft ? (
            <EmptyState title="ยังไม่มีงาน" hint={can ? "กด \"เพิ่มงาน\" เพื่อสร้างงานแรก" : "ให้ผู้ดูแลเพิ่มงาน"} />
          ) : (
            <div className="space-y-4">
              {/* หัวงาน */}
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-xs text-slate-500">ชื่องาน
                  <input value={draft.name} onChange={(e) => set({ name: e.target.value })} disabled={!can} maxLength={60}
                    className="mt-0.5 h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm text-slate-800 disabled:bg-slate-50" />
                </label>
                <label className="text-xs text-slate-500">คำสั่งลัด (คั่นด้วย ,)
                  <input value={draft.shortcuts.join(", ")} disabled={!can}
                    onChange={(e) => set({ shortcuts: e.target.value.split(",").map((s) => s.trimStart()).slice(0, 5) })}
                    onBlur={() => set({ shortcuts: [...new Set(draft.shortcuts.map((s) => s.trim()).filter(Boolean))] })}
                    placeholder="ทำรายละเอียด, product details" className="mt-0.5 h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm text-slate-800 disabled:bg-slate-50" />
                </label>
                <label className="text-xs text-slate-500 sm:col-span-2">คำอธิบาย (Claude เห็นด้วย)
                  <input value={draft.description} onChange={(e) => set({ description: e.target.value })} disabled={!can} maxLength={300}
                    className="mt-0.5 h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm text-slate-800 disabled:bg-slate-50" />
                </label>
                <label className="text-xs text-slate-500">ชุดแม่แบบรายละเอียด (Theme)
                  <select value={draft.theme_id ?? ""} onChange={(e) => set({ theme_id: e.target.value || null })} disabled={!can}
                    className="mt-0.5 h-9 w-full rounded-md border border-slate-300 px-2 text-sm text-slate-800 disabled:bg-slate-50">
                    <option value="">ตามแบรนด์ (ค่าเริ่มต้นเดียวกับปุ่ม AI ใน ERP)</option>
                    {d.themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    {draft.theme_id && !d.themes.some((t) => t.id === draft.theme_id) && <option value={draft.theme_id}>(Theme ที่ถูกลบ — เลือกใหม่)</option>}
                  </select>
                </label>
                <div className="text-xs text-slate-500">ช่องที่มีค่าอยู่แล้ว
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {JOB_OVERWRITES.map((o) => (
                      <button key={o.key} type="button" disabled={!can} onClick={() => set({ overwrite: o.key })} title={o.hint}
                        className={`h-9 rounded-md border px-2.5 text-xs ${draft.overwrite === o.key ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600"}`}>{o.th}</button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                {JOB_STATES.map((s) => <span key={s.key} className="flex items-center gap-1"><span className={`rounded-full border px-2 py-px font-medium ${STATE_TONE[s.key]}`}>{s.th}</span>{s.hint}</span>)}
                {can && <span>· กดป้ายเพื่อสลับ</span>}
              </div>

              <FieldGroups fields={draft.fields} disabled={!can} onChange={(k, v) => set({ fields: { ...draft.fields, [k]: v ?? "skip" } })} />

              {/* ข้อเสนอ 6: ตั้งต่างตามแบรนด์ / ประเภทสินค้า */}
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="text-sm font-medium text-slate-700">ตั้งต่างตามแบรนด์ / ประเภทสินค้า</div>
                <p className="text-xs text-slate-500">เช่น กระเป๋าต้องถามความยาวสายสะพาย · ถ้าเข้าทั้งสองแบบ ประเภทสินค้าชนะแบรนด์ · ช่องที่ไม่ตั้ง = ตามงานหลัก</p>
                <ul className="mt-2 space-y-2">
                  {draft.overrides.map((o) => {
                    const diff = Object.keys(o.fields).length;
                    return (
                      <li key={o.id} className="rounded-md border border-slate-100">
                        <div className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 text-sm">
                          <button type="button" onClick={() => setOpenOv(openOv === o.id ? null : o.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                            <Icon value={openOv === o.id ? "i:chevron-up" : "i:chevron-down"} />
                            <span className="rounded bg-slate-100 px-1.5 text-[11px] text-slate-500">{o.kind === "brand" ? "แบรนด์" : "ประเภทสินค้า"}</span>
                            <span className="min-w-0 truncate text-slate-700">{o.target_name || o.target_id}</span>
                            <span className="text-xs text-slate-400">ต่าง {diff} ช่อง</span>
                          </button>
                          {can && <button type="button" onClick={() => setOv(o.id, () => null)} className="text-xs text-rose-600 hover:underline">เอาออก</button>}
                        </div>
                        {openOv === o.id && (
                          <div className="border-t border-slate-100 p-2.5">
                            <FieldGroups fields={o.fields} inherit={draft.fields} disabled={!can}
                              onChange={(k, v) => setOv(o.id, (x) => { const f = { ...x.fields }; if (v) f[k] = v; else delete f[k]; return { ...x, fields: f }; })} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {can && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <select value={newOv.kind} onChange={(e) => setNewOv({ kind: e.target.value as "brand" | "rule", target: "" })} className="h-8 rounded-md border border-slate-300 px-2 text-xs">
                      <option value="brand">แบรนด์</option><option value="rule">ประเภทสินค้า (กฎ AI)</option>
                    </select>
                    <select value={newOv.target} onChange={(e) => setNewOv({ ...newOv, target: e.target.value })} className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 px-2 text-xs">
                      <option value="">— เลือก{newOv.kind === "brand" ? "แบรนด์" : "ประเภทสินค้า"} —</option>
                      {(newOv.kind === "brand" ? d.brands : d.rules).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                    <button type="button" onClick={addOv} disabled={!newOv.target} className="h-8 rounded-md border border-slate-200 px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50">เพิ่ม</button>
                  </div>
                )}
              </div>

              {/* ท้าย */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button type="button" onClick={() => void openHistory()} className="h-8 rounded-md border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-50"><Icon value="i:history" /> ประวัติ</button>
                  {can && <>
                    <button type="button" onClick={() => void move(-1)} className="h-8 rounded-md border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-50" title="เลื่อนขึ้น"><Icon value="i:chevron-up" /></button>
                    <button type="button" onClick={() => void move(1)} className="h-8 rounded-md border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-50" title="เลื่อนลง"><Icon value="i:chevron-down" /></button>
                    <button type="button" onClick={() => setConfirmArchive(true)} className="h-8 rounded-md border border-rose-200 px-2.5 text-rose-700 hover:bg-rose-50"><Icon value="i:trash" /> ลบงาน</button>
                  </>}
                  {sel.updated_by_name && <span className="text-slate-400">แก้ล่าสุดโดย {sel.updated_by_name}</span>}
                </div>
                {can && (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setDraft(toInput(sel))} disabled={!dirty}
                      className="h-9 rounded-md border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50">คืนค่าที่แก้</button>
                    <SaveButton onSave={save} disabled={!dirty} />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog open={!!pendingSel} onClose={() => setPendingSel(null)}
        onConfirm={() => { const id = pendingSel!; setPendingSel(null); const j = live.find((x) => x.id === id); setSelId(id); setDraft(j ? toInput(j) : null); setShowTrash(false); }}
        title="คุณมีข้อมูลที่ยังไม่ได้บันทึก" message="ต้องการออกจากงานนี้โดยไม่บันทึกหรือไม่?" confirmText="ออกโดยไม่บันทึก" cancelText="อยู่ต่อ" />
      <ConfirmDialog open={confirmArchive} onClose={() => { if (!busy) setConfirmArchive(false); }} onConfirm={() => void archive()} loading={busy}
        title={`ย้าย "${sel?.name ?? ""}" ลงถังขยะ?`} message="Claude จะใช้งานนี้ไม่ได้ทันที · กู้คืนได้จากถังขยะ" confirmText="ย้ายลงถังขยะ" variant="danger" />
      <ConfirmDialog open={!!purge} onClose={() => { if (!busy) setPurge(null); }} onConfirm={() => void doPurge()} loading={busy}
        title={`ลบ "${purge?.name ?? ""}" ถาวร?`} message="ลบแล้วกู้คืนไม่ได้ (ประวัติการแก้ใน audit log ยังอยู่)" confirmText="ลบถาวร" variant="danger" />
      <ERPModal open={!!history} onClose={() => setHistory(null)} title={`ประวัติงาน "${sel?.name ?? ""}"`} size="md" defaultExpanded={false}>
        {history && (history.length === 0 ? <EmptyState title="ยังไม่เคยแก้" hint="แก้แล้วบันทึก ค่าก่อนแก้จะมาอยู่ที่นี่" /> : (
          <ul className="divide-y divide-slate-100">
            {history.map((h, i) => {
              const c = countStates(cleanFieldStates(h.value.fields, true));
              return (
                <li key={i} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="text-slate-700">{h.value.name} <span className="text-xs text-slate-400">· ก่อนแก้ {fmt(h.at)}{h.by ? ` · ตั้งโดย ${h.by}` : ""}</span></div>
                    <div className="text-xs text-slate-500">{c.write} เขียน · {c.ask} ถาม · {JOB_OVERWRITES.find((o) => o.key === h.value.overwrite)?.th}{h.value.overrides.length ? ` · ตั้งต่าง ${h.value.overrides.length}` : ""}</div>
                  </div>
                  {can && <button type="button" disabled={busy} onClick={() => void revert(i)} className="h-8 rounded-md border border-slate-200 px-3 text-xs text-slate-700 hover:bg-slate-50">ย้อนไปค่านี้</button>}
                </li>
              );
            })}
          </ul>
        ))}
      </ERPModal>
    </section>
  );
}
