"use client";
/**
 * /admin/cut-machines — โปรไฟล์เครื่องตัด/เลเซอร์ (P2 · เจ้าของเลือก 2026-12-10)
 *   ตั้งว่าแต่ละประเภทงาน (ตัดขาด / สลัก / ขีดรอย / เส้นเย็บ / บากรอย / เจาะรู / ข้อความ) ใช้ "ชื่อเลเยอร์ + สี" อะไร และลำดับการตัด
 *   ใช้ตอนส่งออกไฟล์เครื่องตัด (DXF แยกเลเยอร์ · PDF แยกสี) — lib/vector-editor/cut-profiles-client → cutProfileOf()
 *   สิทธิ์: ดู = vector.view · แก้ = vector.manage · ลบ = ถังขยะ (กู้ได้ + ย้อนกลับในแจ้งผล) · audit ที่ API
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { AccessDenied, useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ACI_RGB, CUT_JOBS, DEFAULT_CUT_PROFILE, cleanCutProfile, type CutJob, type CutProfile } from "@/lib/vector-editor/cut-export";
import {
  createCutMachineProfile, deleteCutMachineProfile, loadCutMachineProfiles, restoreCutMachineProfile, rowToCutProfile,
  updateCutMachineProfile, type CutMachineRow,
} from "@/lib/vector-editor/cut-profiles-client";

const ACI_NAME: Record<number, string> = { 1: "แดง", 2: "เหลือง", 3: "เขียว", 4: "ฟ้า", 5: "น้ำเงิน", 6: "ม่วงชมพู", 7: "ดำ", 8: "เทา", 9: "เทาอ่อน" };
const JOB_LABEL = Object.fromEntries(CUT_JOBS.map((j) => [j.key, j.label])) as Record<CutJob, string>;

export default function CutMachinesPage() {
  return <PlaygroundShell><CutMachinesView /></PlaygroundShell>;
}

type Draft = { id: string | null; name: string; note: string; profile: CutProfile; is_default: boolean };

function CutMachinesView() {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const canView = can("vector.view");
  const canManage = can("vector.manage");
  const [tab, setTab] = useState<"active" | "trash">("active");
  const [rows, setRows] = useState<CutMachineRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [orig, setOrig] = useState<string>("");

  const load = useCallback(async () => {
    setErr(null); setRows(null);
    try { setRows(await loadCutMachineProfiles(tab === "trash")); } catch (e) { setErr((e as Error).message); }
  }, [tab]);
  useEffect(() => { if (permsReady && canView && (tab === "active" || canManage)) void load(); }, [permsReady, canView, canManage, tab, load]);

  if (permsReady && !canView) return <AccessDenied message="หน้านี้ต้องมีสิทธิ์ดูคลัง Vector" />;

  const openNew = () => {
    const d: Draft = { id: null, name: "", note: "", profile: { ...DEFAULT_CUT_PROFILE, layers: { ...DEFAULT_CUT_PROFILE.layers }, order: [...DEFAULT_CUT_PROFILE.order] }, is_default: !(rows ?? []).length };
    setDraft(d); setOrig(JSON.stringify(d));
  };
  const openEdit = (r: CutMachineRow) => {
    const d: Draft = { id: r.id, name: r.name, note: r.note ?? "", profile: rowToCutProfile(r), is_default: r.is_default };
    setDraft(d); setOrig(JSON.stringify(d));
  };
  const save = async () => {
    if (!draft) return;
    if (!draft.name.trim()) { toast.error("ตั้งชื่อเครื่องก่อนบันทึก"); return; }
    try {
      const body = { name: draft.name, note: draft.note || null, profile: draft.profile, is_default: draft.is_default };
      if (draft.id) await updateCutMachineProfile(draft.id, body); else await createCutMachineProfile(body);
      toast.success("บันทึกแล้ว"); setDraft(null); void load();
    } catch (e) { toast.error((e as Error).message); }
  };
  const makeDefault = async (r: CutMachineRow) => {
    const prev = (rows ?? []).find((x) => x.is_default && x.id !== r.id);
    try {
      await updateCutMachineProfile(r.id, { is_default: true }); void load();
      toast.action(`ตั้ง "${r.name}" เป็นค่าเริ่มตอนส่งออกแล้ว`, "ย้อนกลับ", async () => {
        if (prev) await updateCutMachineProfile(prev.id, { is_default: true }); else await updateCutMachineProfile(r.id, { is_default: false });
        void load();
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const remove = async (r: CutMachineRow) => {
    try {
      await deleteCutMachineProfile(r.id); void load();
      toast.undo(`ย้าย "${r.name}" ไปถังขยะแล้ว`, async () => { await restoreCutMachineProfile(r.id); void load(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const restore = async (r: CutMachineRow) => {
    try { await restoreCutMachineProfile(r.id); toast.success(`กู้ "${r.name}" แล้ว`); void load(); } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="mx-auto max-w-5xl p-3 md:p-6">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-slate-800">โปรไฟล์เครื่องตัด / เลเซอร์</h1>
          <p className="text-[13px] text-slate-500">ตั้งว่าสีและชื่อเลเยอร์ไหน = ตัดขาด / สลัก / ขีดรอย … แล้วเลือกเครื่องตอนส่งออกไฟล์เครื่องตัด (DXF แยกเลเยอร์ · PDF แยกสี ขนาดจริง)</p>
        </div>
        {canManage && tab === "active" && (
          <button type="button" onClick={openNew} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm text-white hover:bg-slate-800">
            <Icon value="i:plus" /> เพิ่มเครื่อง
          </button>
        )}
      </div>

      {canManage && (
        <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as "active" | "trash")} className="mb-3"
          items={[{ key: "active", label: "เครื่องที่ใช้อยู่" }, { key: "trash", label: "ถังขยะ" }]} />
      )}

      {err ? <ErrorState title="โหลดโปรไฟล์ไม่สำเร็จ" hint={err} onRetry={load} />
        : !rows ? <LoadingState rows={3} />
        : !rows.length ? (
          tab === "trash" ? <EmptyState title="ถังขยะว่าง" />
            : <EmptyState title="ยังไม่มีโปรไฟล์เครื่อง" hint={`ตอนนี้ส่งออกด้วยค่ามาตรฐาน: ${DEFAULT_CUT_PROFILE.name}`}
                onCreate={canManage ? openNew : undefined} createLabel="เพิ่มเครื่องแรก" />
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {rows.map((r) => {
              const p = rowToCutProfile(r);
              return (
                <li key={r.id} className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-medium text-slate-800">{r.name}</span>
                        {r.is_default && <ToneChip tone="success" size="xs">ค่าเริ่มตอนส่งออก</ToneChip>}
                      </div>
                      {r.note && <div className="mt-0.5 line-clamp-2 text-[12px] text-slate-500">{r.note}</div>}
                    </div>
                  </div>
                  <ul className="mt-2 flex flex-wrap gap-1">
                    {p.order.filter((j) => p.layers[j].export).map((j) => (
                      <li key={j} className="inline-flex items-center gap-1 rounded border border-slate-100 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-600" title={`เลเยอร์ ${p.layers[j].name} · สี ACI ${p.layers[j].aci}`}>
                        <span className="h-2.5 w-2.5 rounded-sm border border-slate-300" style={{ background: p.layers[j].color }} />
                        {JOB_LABEL[j]}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 text-[11px] text-slate-400">
                    {tab === "trash" ? `ลบโดย ${r.deleted_by_name ?? "—"}` : `แก้ล่าสุดโดย ${r.updated_by_name ?? r.created_by_name ?? "—"}`}
                  </div>
                  {canManage && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {tab === "trash" ? (
                        <button type="button" onClick={() => void restore(r)} className="rounded-md border border-slate-200 px-2.5 py-1 text-[12px] text-slate-700 hover:bg-slate-50">กู้คืน</button>
                      ) : (
                        <>
                          <button type="button" onClick={() => openEdit(r)} className="rounded-md bg-indigo-50 px-2.5 py-1 text-[12px] font-medium text-indigo-800 hover:bg-indigo-100">แก้ไข</button>
                          {!r.is_default && <button type="button" onClick={() => void makeDefault(r)} className="rounded-md border border-slate-200 px-2.5 py-1 text-[12px] text-slate-700 hover:bg-slate-50">ตั้งเป็นค่าเริ่ม</button>}
                          <button type="button" onClick={() => void remove(r)} className="rounded-md border border-rose-200 px-2.5 py-1 text-[12px] text-rose-700 hover:bg-rose-50">ลบ</button>
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

      {draft && (
        <ERPModal open size="lg" title={draft.id ? `แก้โปรไฟล์: ${draft.name || "…"}` : "เพิ่มเครื่องตัด / เลเซอร์"} storageKey="cut-machine-edit"
          onClose={() => setDraft(null)} hasUnsavedChanges={JSON.stringify(draft) !== orig}
          footer={<div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDraft(null)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50">ยกเลิก</button>
            <SaveButton onSave={save} disabled={JSON.stringify(draft) === orig} />
          </div>}>
          <ProfileEditor draft={draft} onChange={setDraft} />
        </ERPModal>
      )}
    </div>
  );
}

function ProfileEditor({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const p = draft.profile;
  const setLayer = (j: CutJob, patch: Partial<CutProfile["layers"][CutJob]>) => {
    const next = cleanCutProfile({ ...p, layers: { ...p.layers, [j]: { ...p.layers[j], ...patch, ...(patch.aci ? { color: ACI_RGB[patch.aci] ?? p.layers[j].color } : {}) } } });
    onChange({ ...draft, profile: { ...next, key: p.key, name: p.name } });
  };
  const move = (i: number, d: -1 | 1) => {
    const order = [...p.order]; const k = i + d;
    if (k < 0 || k >= order.length) return;
    [order[i], order[k]] = [order[k], order[i]];
    onChange({ ...draft, profile: { ...p, order } });
  };
  const dupColors = useMemo(() => {
    const seen = new Map<number, CutJob[]>();
    for (const { key } of CUT_JOBS) if (key !== "text" && p.layers[key].export) seen.set(p.layers[key].aci, [...(seen.get(p.layers[key].aci) ?? []), key]);
    return [...seen.values()].filter((v) => v.length > 1);
  }, [p]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-[13px]">
          <span className="text-slate-600">ชื่อเครื่อง *</span>
          <input value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} maxLength={80} placeholder="เช่น เลเซอร์ CO2 ห้องตัด"
            className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm" />
        </label>
        <label className="flex items-center gap-2 self-end pb-2 text-[13px] text-slate-700">
          <input type="checkbox" checked={draft.is_default} onChange={(e) => onChange({ ...draft, is_default: e.target.checked })} />
          ใช้เป็นค่าเริ่มตอนส่งออก
        </label>
        <label className="block text-[13px] md:col-span-2">
          <span className="text-slate-600">โน้ต (รุ่นเครื่อง · โปรแกรมที่เปิดไฟล์ · ข้อควรระวัง)</span>
          <textarea value={draft.note} onChange={(e) => onChange({ ...draft, note: e.target.value })} maxLength={1000} rows={2}
            className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
        </label>
      </div>

      <div>
        <div className="mb-1 text-[13px] font-medium text-slate-700">สีและชื่อเลเยอร์ต่อประเภทงาน · เรียงตามลำดับการตัด (บนสุดตัดก่อน)</div>
        <p className="mb-2 text-[12px] text-slate-500">เครื่องส่วนใหญ่แยกงานด้วยสี — ตั้งให้ตรงกับที่ตั้งไว้ในโปรแกรมของเครื่อง · ชื่อเลเยอร์ใช้ได้เฉพาะ A-Z 0-9 _ - (ไม่เกิน 31 ตัว)</p>
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {p.order.map((j, i) => {
            const l = p.layers[j];
            return (
              <li key={j} className={`grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1.5 p-2 md:grid-cols-[auto_120px_1fr_200px_auto] ${l.export ? "" : "opacity-50"}`}>
                <div className="flex flex-col">
                  <button type="button" aria-label="เลื่อนขึ้น" disabled={i === 0} onClick={() => move(i, -1)} className="h-4 text-[11px] text-slate-500 disabled:opacity-30"><Icon value="i:chevron-up" /></button>
                  <button type="button" aria-label="เลื่อนลง" disabled={i === p.order.length - 1} onClick={() => move(i, 1)} className="h-4 text-[11px] text-slate-500 disabled:opacity-30"><Icon value="i:chevron-down" /></button>
                </div>
                <span className="text-[13px] font-medium text-slate-700">{i + 1}. {JOB_LABEL[j]}</span>
                <input value={l.name} onChange={(e) => setLayer(j, { name: e.target.value })} aria-label={`ชื่อเลเยอร์ ${JOB_LABEL[j]}`}
                  className="col-span-2 h-8 rounded-md border border-slate-200 px-2 font-mono text-[12px] md:col-span-1" />
                <div className="col-span-2 flex flex-wrap gap-1 md:col-span-1" role="radiogroup" aria-label={`สี ${JOB_LABEL[j]}`}>
                  {Object.keys(ACI_RGB).map(Number).map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={l.aci === n} title={`${ACI_NAME[n]} (ACI ${n})`} onClick={() => setLayer(j, { aci: n })}
                      className={`h-6 w-6 rounded border ${l.aci === n ? "ring-2 ring-indigo-500 ring-offset-1" : "border-slate-300"}`} style={{ background: ACI_RGB[n] }} />
                  ))}
                </div>
                <label className="col-span-2 flex items-center gap-1.5 text-[12px] text-slate-600 md:col-span-1">
                  <input type="checkbox" checked={l.export} onChange={(e) => setLayer(j, { export: e.target.checked })} /> ส่งออก
                </label>
              </li>
            );
          })}
        </ul>
        {dupColors.length > 0 && (
          <div className="mt-2 rounded-md bg-amber-50 px-2.5 py-1.5 text-[12px] text-amber-800">
            สีซ้ำกัน: {dupColors.map((g) => g.map((j) => JOB_LABEL[j]).join(" + ")).join(" · ")} — ถ้าเครื่องแยกงานด้วยสี งานเหล่านี้จะถูกตัดแบบเดียวกัน
          </div>
        )}
      </div>
    </div>
  );
}
