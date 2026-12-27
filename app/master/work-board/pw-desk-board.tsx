"use client";
/**
 * จ่ายงานเหมา แบบ 2 "รายโต๊ะ" (2026-12-11 เจ้าของเลือก)
 *   ใช้ผังห้องแผนก/โต๊ะเดียวกับตัวเลือกคน (components/seat-map · ui_config seat_layout:production)
 *   แต่ละคนโชว์งานเหมาที่ยังค้าง (รวมที่แจกจากแบบ 1/ตารางการ์ด) · "เพิ่มงานให้โต๊ะนี้" (ยิง/เลือกใบ → งาน → จำนวน) ทีละตัว
 *   ลากงานไปวางที่คนอื่น = ย้ายคน (POST action reassign · ย้อนกลับได้ · audit)
 */
import { useCallback, useEffect, useMemo, useState, type DragEvent } from "react";
import { ERPModal } from "@/components/modal";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { MoMultiPickerModal } from "@/components/mo-picker";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { ScanInput } from "@/components/scan-input";
import { QtyStepper } from "@/components/qty-stepper";
import { SaveButton } from "@/components/save-button";
import { PersonAvatar, useSeatLayout } from "@/components/seat-map";
import { parseScanned } from "@/lib/scan-code";
import { seatRooms, NO_DEPT } from "@/lib/seat-layout";
import { apiFetch } from "@/lib/api";
import { pwJobKey, pwJobStates } from "@/lib/piecework-dispatch";
import type { PwJob, PwMoInfo, PwRow } from "@/app/api/mo/piecework/batch/route";
import { PwJobPicker, type PwBomJob } from "./pw-job-picker";
import { PW_FALLBACK_ICON } from "./pw-ui";
import { pwBtn as btn, pwFmt as fmt, pwNewId as newId, pwPersonLabel, pwToday, type PwPerson } from "./pw-ui";

const DRAG = "text/pw-row";

export function PwDeskBoard({ craftsmen, departments, jobs, canEdit, canSetupJobs, onJobsChanged, refreshKey = 0 }: {
  craftsmen: PwPerson[]; departments: { id: string; name: string }[]; jobs: PwJob[];
  canEdit: boolean; canSetupJobs: boolean; onJobsChanged: () => void; refreshKey?: number;
}) {
  const t = useT(); const toast = useToast();
  const { layout } = useSeatLayout("production");
  const [rows, setRows] = useState<PwRow[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [addFor, setAddFor] = useState<string[] | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { const j = await apiFetch("/api/mo/piecework/batch?open=1").then((r) => r.json()); setRows((j.data ?? []) as PwRow[]); }
    catch { setRows([]); toast.error(t("โหลดงานค้างไม่สำเร็จ", "Couldn't load open jobs")); }
  }, [toast, t]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const byPerson = useMemo(() => {
    const m = new Map<string, PwRow[]>();
    for (const r of rows ?? []) { const k = r.assignee_id ?? `nm:${r.assignee_name}`; m.set(k, [...(m.get(k) ?? []), r]); }
    return m;
  }, [rows]);
  const rooms = useMemo(() => seatRooms(layout, [...departments.map((d) => d.id), NO_DEPT], craftsmen), [layout, departments, craftsmen]);
  const deptName = (id: string) => (id === NO_DEPT ? t("ไม่มีแผนก", "No department") : departments.find((d) => d.id === id)?.name ?? "—");
  const personOf = (id: string) => craftsmen.find((p) => p.id === id);

  const reassign = async (rowId: string, toId: string) => {
    const row = rows?.find((r) => r.id === rowId); const to = personOf(toId);
    if (!row || !to || row.assignee_id === toId) return;
    const prev = { id: row.id, assignee_id: row.assignee_id, assignee_name: row.assignee_name };
    setRows((rs) => (rs ?? []).map((r) => (r.id === rowId ? { ...r, assignee_id: toId, assignee_name: to.name } : r)));
    try {
      const r = await apiFetch("/api/mo/piecework/batch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "reassign", id: rowId, assignee_id: toId, assignee_name: to.name }) });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || "x");
      toast.undo(t(`ย้าย ${row.job_name} ไปให้ ${pwPersonLabel(to)}`, `Moved ${row.job_name} to ${pwPersonLabel(to)}`), async () => {
        await apiFetch("/api/mo/piecework/batch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore", rows: [prev] }) });
        void load();
      });
    } catch (e) { toast.error(e instanceof Error && e.message !== "x" ? e.message : t("ย้ายไม่สำเร็จ", "Move failed")); void load(); }
  };
  const onDrop = (e: DragEvent, toId: string) => { e.preventDefault(); setOverId(null); const id = e.dataTransfer.getData(DRAG); if (id && canEdit) void reassign(id, toId); };

  const personCard = (pid: string) => {
    const p = personOf(pid); if (!p) return null;
    const list = byPerson.get(pid) ?? [];
    return (
      <div key={pid} onDragOver={(e) => { if (canEdit) { e.preventDefault(); setOverId(pid); } }} onDragLeave={() => setOverId((o) => (o === pid ? null : o))} onDrop={(e) => onDrop(e, pid)}
        className={`rounded-lg border bg-white p-1.5 ${overId === pid ? "border-violet-500 ring-2 ring-violet-200" : "border-slate-200"}`}>
        <div className="flex items-center gap-1.5">
          <PersonAvatar p={p} size={26} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{pwPersonLabel(p)}</span>
          <span className={`rounded-full px-1.5 text-[11px] ${list.length ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>{list.length ? t(`ค้าง ${list.length}`, `${list.length} open`) : t("ว่าง", "Free")}</span>
          {canEdit && <button type="button" onClick={() => setAddFor([pid])} aria-label={t("เพิ่มงานให้คนนี้", "Add a job for this person")} className="h-7 w-7 rounded text-violet-600 hover:bg-violet-50"><Icon value="i:plus" size={14} /></button>}
        </div>
        {list.length > 0 && <div className="mt-1 space-y-1">{list.map((r) => { const j = r.job_id ? jobs.find((x) => x.id === r.job_id) : undefined; return (
          <div key={r.id} draggable={canEdit} onDragStart={(e) => e.dataTransfer.setData(DRAG, r.id)} title={t("ลากไปวางที่คนอื่น = ย้ายคน", "Drag onto someone else to move it")}
            className={`flex items-center gap-1.5 rounded-md bg-slate-50 px-1.5 py-1 text-[12px] ${canEdit ? "cursor-grab active:cursor-grabbing" : ""}`}>
            <Icon value={j?.icon || PW_FALLBACK_ICON} size={16} />
            <span className="min-w-0 flex-1 truncate"><span className="font-medium text-slate-700">{j ? t(j.name, j.name_en || j.name) : r.job_name}</span> <span className="font-mono text-slate-400">{r.product_sku ?? r.mo_no}</span></span>
            <span className="tabular-nums text-slate-600">{fmt(r.total_qty)}</span>
          </div>); })}</div>}
      </div>
    );
  };

  if (rows === null) return <div className="py-10 text-center text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>;
  const anyTables = rooms.some((r) => r.tables.length);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="inline-flex items-center gap-1.5 text-slate-600"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> {t("แสดงคนที่ยังไม่มีโต๊ะทั้งหมด", "Show everyone without a table")}</label>
        <button type="button" onClick={() => void load()} className={`${btn} h-8 border-slate-200 bg-white text-slate-600`}><Icon name="refresh" /> {t("โหลดใหม่", "Reload")}</button>
        <span className="text-[12px] text-slate-400">{t("จัดโต๊ะได้ที่ป๊อปเลือกคน → ปุ่ม \"จัดที่นั่ง\"", "Arrange tables in the person picker → \"Arrange seats\"")}</span>
      </div>
      {!anyTables && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{t("ยังไม่มีใครจัดโต๊ะ — ตอนนี้โชว์ตามแผนก (คนที่มีงานค้าง)", "No tables arranged yet — showing by department (people with open jobs)")}</div>}
      {rooms.map((room) => {
        const unseat = room.unseated.filter((id) => showAll || byPerson.has(id));
        if (!room.tables.length && !unseat.length) return null;
        return (
          <section key={room.id} className="rounded-2xl border border-slate-200 bg-slate-50/50 p-2.5">
            <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-700"><Icon value="i:door" size={16} /> {deptName(room.id)}</h3>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {room.tables.map(({ table, people }) => (
                <div key={table.id} className="rounded-xl border border-amber-200 bg-amber-50/40 p-2">
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <Icon value="i:table" size={15} />
                    <span className="flex-1 truncate text-sm font-semibold text-amber-900">{t(table.name, table.name_en || table.name)}</span>
                    {canEdit && people.length > 0 && <button type="button" onClick={() => setAddFor(people)} className="inline-flex h-7 items-center gap-1 rounded-md border border-violet-300 bg-white px-2 text-[12px] text-violet-700"><Icon value="i:plus" size={12} />{t("เพิ่มงานให้โต๊ะนี้", "Add job to this table")}</button>}
                  </div>
                  <div className="space-y-1.5">{people.length ? people.map(personCard) : <div className="py-2 text-center text-[12px] text-slate-400">{t("โต๊ะว่าง", "Empty table")}</div>}</div>
                </div>
              ))}
              {unseat.length > 0 && (
                <div className="rounded-xl border border-dashed border-slate-300 p-2">
                  <div className="mb-1.5 text-[12px] font-medium text-slate-500">{t("ยังไม่มีโต๊ะ", "No table yet")}</div>
                  <div className="space-y-1.5">{unseat.map(personCard)}</div>
                </div>
              )}
            </div>
          </section>
        );
      })}
      {addFor && <AddJobModal people={addFor.map(personOf).filter(Boolean) as PwPerson[]} jobs={jobs} canSetupJobs={canSetupJobs} onJobsChanged={onJobsChanged}
        onClose={() => setAddFor(null)} onSaved={() => { void load(); }} />}
    </div>
  );
}

/** เพิ่มงานเหมาให้คน/โต๊ะ ทีละตัว: เลือกคน → ยิง/เลือกใบ → งาน → จำนวน → บันทึก (แถวเดียว) */
function AddJobModal({ people, jobs, canSetupJobs, onJobsChanged, onClose, onSaved }: {
  people: PwPerson[]; jobs: PwJob[]; canSetupJobs: boolean; onJobsChanged: () => void; onClose: () => void; onSaved: () => void;
}) {
  const t = useT(); const toast = useToast();
  const [pid, setPid] = useState(people.length === 1 ? people[0].id : "");
  const [mo, setMo] = useState<PwMoInfo | null>(null);
  const [job, setJob] = useState<PwJob | null>(null);
  const [qty, setQty] = useState(0); const [factor, setFactor] = useState(1);
  const [rate, setRate] = useState<number | "">("");
  const [jobOpen, setJobOpen] = useState(false); const [pickOpen, setPickOpen] = useState(false);
  const [busy, setBusy] = useState(false); const [batchId, setBatchId] = useState(newId());
  const loadMo = async (no: string) => {
    const j = await apiFetch(`/api/mo/piecework/batch?mo_nos=${encodeURIComponent(no)}`).then((r) => r.json()).catch(() => null);
    const m = (j?.data ?? [])[0] as PwMoInfo | undefined;
    if (!m) { toast.error(t("ไม่พบใบสั่งผลิตนี้", "Order not found")); return; }
    setMo(m); setJob(null); setQty(0);
  };
  const onScan = (raw: string) => { const p = parseScanned(raw); const code = p.kind === "mo" && !p.byId ? p.code.toUpperCase() : /^MO-/i.test(raw.trim()) ? raw.trim().toUpperCase() : null;
    if (!code) { toast.error(t("อ่านเลขใบสั่งผลิตไม่ออก", "Couldn't read a production order number")); return; } void loadMo(code); };
  const states = mo ? pwJobStates(mo.qty, [], mo.existing) : [];
  const bomJobs: PwBomJob[] = (mo?.tmpl ?? []).map((tp) => { const st = states.find((s) => s.key === pwJobKey(tp.job_id, tp.job_name)); return { job_id: tp.job_id, job_name: tp.job_name, need: tp.qty_per * (mo?.qty ?? 0), paid: st?.before ?? 0 }; });
  const pickJob = (id: string) => {
    const j = jobs.find((x) => x.id === id) ?? null; setJob(j); if (!j || !mo) return;
    const tp = mo.tmpl.find((x) => pwJobKey(x.job_id, x.job_name) === pwJobKey(j.id, j.name));
    const per = tp?.qty_per ?? (j.default_multiplier || 1);
    const before = states.find((s) => s.key === pwJobKey(j.id, j.name))?.before ?? 0;
    setQty(Math.max(0, mo.qty * per - before)); setFactor(per); setRate(tp && tp.rate > 0 ? tp.rate : "");
  };
  const person = people.find((p) => p.id === pid);
  const save = async () => {
    if (!person || !mo || !job || !(qty > 0)) { toast.error(t("เลือกคน ใบงาน งาน และจำนวนให้ครบ", "Pick person, order, job and quantity")); return; }
    const tp = mo.tmpl.find((x) => pwJobKey(x.job_id, x.job_name) === pwJobKey(job.id, job.name));
    setBusy(true);
    try {
      const line = { key: newId(), mo_no: mo.mo_no, job_id: job.id, job_name: job.name, rate: Number(rate) || 0, needs_rate: rate === "", qty_per: tp?.qty_per ?? (job.default_multiplier || 1), qty,
        assignee_id: person.id, assignee_name: person.name, wo_id: mo.wos.length === 1 ? mo.wos[0].id : null };
      const r = await apiFetch("/api/mo/piecework/batch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ batch_id: batchId, date: pwToday(), save_bom: false, lines: [line] }) });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || "x");
      toast.success(t(`เพิ่ม ${job.name} ให้ ${pwPersonLabel(person)} แล้ว`, `Added ${job.name} for ${pwPersonLabel(person)}`));
      onSaved(); setMo(null); setJob(null); setQty(0); setBatchId(newId());
    } catch (e) { toast.error(e instanceof Error && e.message !== "x" ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); }
  };
  return (
    <ERPModal open onClose={onClose} size="md" title={t("เพิ่มงานเหมา", "Add a piecework job")} hasUnsavedChanges={!!mo && !!job}
      footer={<div className="flex items-center gap-2"><div className="flex-1" /><button type="button" onClick={onClose} className={`${btn} border-slate-200`}>{t("ปิด", "Close")}</button>
        <SaveButton onSave={save} saving={busy} disabled={!person || !mo || !job || !(qty > 0)} label={t("บันทึก", "Save")} /></div>}>
      <div className="space-y-3">
        {people.length > 1 && <div className="flex flex-wrap gap-1.5">{people.map((p) => (
          <button key={p.id} type="button" onClick={() => setPid(p.id)} className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-sm ${pid === p.id ? "border-violet-600 bg-violet-50 text-violet-800" : "border-slate-200"}`}><PersonAvatar p={p} size={22} />{pwPersonLabel(p)}</button>))}</div>}
        {!mo ? (
          <div className="flex flex-wrap items-start gap-2">
            <div className="min-w-[14rem] flex-1"><ScanInput compact onScan={onScan} paused={pickOpen || jobOpen} placeholder={t("ยิงใบสั่งผลิต หรือพิมพ์เลข MO", "Scan an order or type the MO number")} /></div>
            <button type="button" onClick={() => setPickOpen(true)} className={`${btn} border-slate-200`}><Icon value="i:list-check" size={15} /> {t("เลือกจากรายการ", "Pick from list")}</button>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 p-2">
            <HoverImage url={mo.image_url} size={44} />
            <div className="min-w-0 flex-1"><div className="font-mono text-sm font-semibold">{mo.product_sku ?? mo.mo_no}</div><div className="text-[12px] text-slate-500">{mo.mo_no} · {t(`สั่ง ${fmt(mo.qty)} ชิ้น`, `${fmt(mo.qty)} ordered`)}</div></div>
            <button type="button" onClick={() => { setMo(null); setJob(null); }} className="text-[12px] text-slate-400 hover:text-slate-700">{t("เปลี่ยนใบ", "Change")}</button>
          </div>
        )}
        {mo && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setJobOpen(true)} className="flex min-h-11 items-center gap-2 rounded-xl border border-violet-300 px-3 hover:border-violet-500">
              <Icon value={job?.icon || PW_FALLBACK_ICON} size={26} animate="hoverloop" /><span className="font-medium">{job ? t(job.name, job.name_en || job.name) : t("เลือกงาน", "Pick job")}</span>
            </button>
            {job && <QtyStepper quick value={qty} onChange={setQty} factor={factor} onFactor={setFactor} ariaLabel={t("จำนวนชิ้น", "Pieces")} />}
            {job && <label className="flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2 text-sm">฿<input type="number" min={0} step="any" value={rate} placeholder={t("รอราคา", "No rate")} onChange={(e) => setRate(e.target.value === "" ? "" : Math.max(0, Number(e.target.value) || 0))} className="w-16 text-right tabular-nums focus:outline-none" /></label>}
          </div>
        )}
      </div>
      <MoMultiPickerModal open={pickOpen} onClose={() => setPickOpen(false)} single onConfirm={(rs) => { if (rs[0]) void loadMo(rs[0].mo_no); }} />
      <PwJobPicker open={jobOpen} onClose={() => setJobOpen(false)} jobs={jobs} bomJobs={bomJobs} canSetup={canSetupJobs} onJobsChanged={onJobsChanged} onPick={pickJob} />
    </ERPModal>
  );
}
