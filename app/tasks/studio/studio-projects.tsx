"use client";

/**
 * 🎨 Creative Studio — หน้าโปรเจกต์ (แบบ A การ์ดรูป · เจ้าของเลือก 2026-12-04)
 *   PC: ค้นหา/กรอง · สร้าง · แก้ · ทำซ้ำ · ลบเข้าถังขยะ (ย้อนกลับได้ 5 วิ) · ⚙️ ชุดขนาด (studio.manage)
 *   มือถือ (<768px): ดู + อนุมัติ/ส่งกลับแก้ เท่านั้น (ตัวแก้งานเต็มใช้บน PC)
 *   กดการ์ด / ?p=<id> = เปิดหน้าโปรเจกต์ (รอบ 2: แท็บรูปตัวอย่าง + AI อ่านรูป · project-detail.tsx)
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { ConfirmDialog } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ToneChip } from "@/components/tone-chip";
import { BrandSelect } from "@/components/brand-select";
import { ERPInput, ERPSelect } from "@/components/form";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { useMediaQuery } from "@/lib/use-media-query";
import { apiFetch } from "@/lib/api";
import type { CreativeTaskPickerValue } from "@/components/pickers";
import { formatDateTime } from "@/lib/date";
import { STUDIO_STATUSES, filterProjects, statusInfo, type StudioListRow, type StudioStatus } from "@/lib/creative-studio";
import { studioWrite, useStudioData } from "./use-studio";
import { ProjectFormModal } from "./project-form-modal";
import { SizesSettingsModal } from "./sizes-settings-modal";
import { ProjectDetail } from "./project-detail";

const imgUrl = (key: string | null) => (key ? `/api/r2-image?key=${encodeURIComponent(key)}&w=600` : null);

export function StudioProjects() {
  const toast = useToast();
  const { user } = useAuth();
  const isPhone = !useMediaQuery("(min-width: 768px)");
  const [trash, setTrash] = useState(false);
  const { data, setData, loading, error, reload } = useStudioData(trash);
  const { can } = data;
  const editable = can.edit && !isPhone;

  const [q, setQ] = useState("");
  const [brandId, setBrandId] = useState("");
  const [status, setStatus] = useState("");
  const [mine, setMine] = useState(false);
  const [form, setForm] = useState<{ mode: "new"; task?: CreativeTaskPickerValue | null } | { mode: "edit"; row: StudioListRow } | null>(null);
  const [sizesOpen, setSizesOpen] = useState(false);
  const [hardDel, setHardDel] = useState<StudioListRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const detailRow = !trash && detailId ? data.rows.find((r) => r.id === detailId) ?? null : null;
  const openDetail = (id: string | null) => {
    setDetailId(id);
    try {
      const u = new URL(window.location.href);
      if (id) u.searchParams.set("p", id); else u.searchParams.delete("p");
      u.searchParams.delete("new"); u.searchParams.delete("task");
      window.history.replaceState(window.history.state, "", u.toString());
    } catch { /* */ }
  };

  // ?p=<id> → เปิดโปรเจกต์นั้น · ?new=1&task=<id> → สร้างโปรเจกต์จากใบงาน Creative (ครั้งเดียวหลังโหลด)
  const [deepLinked, setDeepLinked] = useState(false);
  useEffect(() => {
    if (deepLinked || loading || trash) return;
    setDeepLinked(true);
    const sp = new URLSearchParams(window.location.search);
    const id = sp.get("p");
    const row = id ? data.rows.find((r) => r.id === id) : null;
    if (row) { setDetailId(row.id); return; }
    if (sp.get("new") === "1" && editable) {
      const taskId = sp.get("task");
      if (!taskId) { setForm({ mode: "new" }); return; }
      void apiFetch(`/api/pickers/creative-tasks?ids=${encodeURIComponent(taskId)}`)
        .then((r) => r.json())
        .then((j) => setForm({ mode: "new", task: (j.data?.[0] as CreativeTaskPickerValue | undefined) ?? null }))
        .catch(() => setForm({ mode: "new" }));
    }
  }, [deepLinked, loading, trash, data.rows, editable]);

  const rows = useMemo(
    () => filterProjects(data.rows, { q, brandId, status, mineId: mine ? user?.id ?? null : null }),
    [data.rows, q, brandId, status, mine, user?.id],
  );
  const filtered = !!(q || brandId || status || mine);
  const clearFilters = () => { setQ(""); setBrandId(""); setStatus(""); setMine(false); };

  const replaceRow = (row: StudioListRow) => setData((d) => ({ ...d, rows: d.rows.map((r) => (r.id === row.id ? row : r)) }));
  const addRow = (row: StudioListRow) => setData((d) => ({ ...d, rows: [row, ...d.rows] }));
  const dropRow = (id: string) => setData((d) => ({ ...d, rows: d.rows.filter((r) => r.id !== id) }));

  async function duplicate(row: StudioListRow) {
    setBusyId(row.id);
    try {
      const { data: copy } = await studioWrite<{ data: StudioListRow }>("/api/studio", "POST", { duplicate_of: row.id });
      addRow(copy);
      toast.undo(`ทำซ้ำ "${row.name}" แล้ว`, async () => {
        await studioWrite(`/api/studio/${copy.id}`, "DELETE");
        dropRow(copy.id);
      }, { label: "ยกเลิกสำเนา" });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusyId(null); }
  }

  async function moveToTrash(row: StudioListRow) {
    setBusyId(row.id);
    try {
      await studioWrite(`/api/studio/${row.id}`, "DELETE");
      dropRow(row.id);
      toast.undo(`ย้าย "${row.name}" ไปถังขยะแล้ว`, async () => {
        const { data: back } = await studioWrite<{ data: StudioListRow }>(`/api/studio/${row.id}`, "PATCH", { restore: true });
        addRow(back);
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusyId(null); }
  }

  async function restore(row: StudioListRow) {
    setBusyId(row.id);
    try {
      await studioWrite(`/api/studio/${row.id}`, "PATCH", { restore: true });
      dropRow(row.id);
      toast.success(`กู้คืน "${row.name}" แล้ว`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusyId(null); }
  }

  async function hardDelete(row: StudioListRow) {
    try {
      await studioWrite(`/api/studio/${row.id}?hard=1`, "DELETE");
      dropRow(row.id);
      toast.success(`ลบ "${row.name}" ถาวรแล้ว`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setHardDel(null); }
  }

  async function setRowStatus(row: StudioListRow, to: StudioStatus) {
    const from = row.status;
    setBusyId(row.id);
    try {
      const { data: saved } = await studioWrite<{ data: StudioListRow }>(`/api/studio/${row.id}`, "PATCH", { status: to });
      replaceRow(saved);
      toast.undo(`"${row.name}" → ${statusInfo(to).th}`, async () => {
        const { data: back } = await studioWrite<{ data: StudioListRow }>(`/api/studio/${row.id}`, "PATCH", { status: from });
        replaceRow(back);
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusyId(null); }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-3 md:p-5">
      {detailRow ? (
        <ProjectDetail row={detailRow} phone={isPhone} sizes={data.sizes} canEdit={editable} canApprove={can.approve} busy={busyId === detailRow.id}
          onBack={() => openDetail(null)} onEdit={() => setForm({ mode: "edit", row: detailRow })}
          onStatus={(to) => void setRowStatus(detailRow, to)} />
      ) : (<>
        {/* หัวหน้า */}
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-semibold text-slate-800">{trash ? "ถังขยะ Creative Studio" : "Creative Studio"}</h1>
            <p className="text-sm text-slate-500">
              {trash ? "โปรเจกต์ที่ลบไว้ กู้คืนได้ทุกเมื่อ" : isPhone ? "ดูงานและอนุมัติ · แก้งานเต็มใช้บนคอม" : "โปรเจกต์แบนเนอร์ — 1 โปรเจกต์ทำได้หลายขนาด ผูกสินค้าและใบงาน Creative ได้"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {can.manage && !trash && !isPhone && (
              <button type="button" onClick={() => setSizesOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50">
                <Icon name="settings" /> ขนาดแพลตฟอร์ม
              </button>
            )}
            <button type="button" onClick={() => setTrash((v) => !v)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50">
              <Icon name={trash ? "arrow-left" : "trash"} /> {trash ? "กลับ" : "ถังขยะ"}
            </button>
            {editable && !trash && (
              <button type="button" onClick={() => setForm({ mode: "new" })} className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-700">
                <Icon name="plus" /> โปรเจกต์ใหม่
              </button>
            )}
          </div>
        </div>
  
        {/* ตัวกรอง */}
        {!trash && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-[180px] flex-1"><ERPInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อ / รหัสสินค้า / เลขใบงาน" leftIcon={<Icon name="search" />} /></div>
            <BrandSelect brands={data.brands} value={brandId} onChange={setBrandId} emptyLabel="ทุกแบรนด์" className="w-40" />
            <ERPSelect value={status} onChange={(e) => setStatus(e.target.value)} className="w-40"
              options={[{ value: "", label: "ทุกสถานะ" }, ...STUDIO_STATUSES.map((s) => ({ value: s.key, label: s.th }))]} />
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-slate-600">
              <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> ของฉัน
            </label>
          </div>
        )}
  
        {loading ? <LoadingState variant="cards" rows={6} />
          : error ? <ErrorState title="โหลดโปรเจกต์ไม่ได้" hint={error} onRetry={() => void reload()} />
          : trash ? (
            <TrashList rows={data.rows} canRestore={can.edit} canHardDelete={can.manage} busyId={busyId} onRestore={restore} onHardDelete={setHardDel} />
          ) : !rows.length ? (
            <EmptyState icon={<Icon name="palette" />}
              title={filtered ? "ไม่พบโปรเจกต์" : "ยังไม่มีโปรเจกต์"}
              hint={filtered ? "ลองเปลี่ยนคำค้นหรือตัวกรอง" : editable ? "กดสร้างโปรเจกต์ใหม่ เพื่อเริ่มทำแบนเนอร์" : "เมื่อทีมสร้างโปรเจกต์ จะขึ้นที่นี่"}
              onClearFilters={filtered ? clearFilters : undefined}
              onCreate={!filtered && editable ? () => setForm({ mode: "new" }) : undefined} createLabel="โปรเจกต์ใหม่" />
          ) : (
            <div className={isPhone ? "grid grid-cols-1 gap-3" : "grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4"}>
              {rows.map((r) => (
                <ProjectCard key={r.id} row={r} phone={isPhone} busy={busyId === r.id}
                  canEdit={editable} canApprove={can.approve}
                  onOpen={() => openDetail(r.id)}
                  onDuplicate={() => void duplicate(r)}
                  onTrash={() => void moveToTrash(r)}
                  onStatus={(to) => void setRowStatus(r, to)} />
              ))}
            </div>
          )}
      </>)}

      {form && (
        <ProjectFormModal
          key={form.mode === "edit" ? form.row.id : "new"}
          open onClose={() => setForm(null)}
          row={form.mode === "edit" ? form.row : null}
          sizes={data.sizes} brands={data.brands}
          readOnly={!editable}
          initialTask={form.mode === "new" ? form.task ?? null : null}
          canApprove={can.approve}
          onSaved={(row, created) => { if (created) { addRow(row); openDetail(row.id); } else replaceRow(row); setForm(null); }}
          onTrash={form.mode === "edit" && editable ? () => { const r = form.row; setForm(null); if (detailId === r.id) openDetail(null); void moveToTrash(r); } : undefined}
        />
      )}
      {sizesOpen && (
        <SizesSettingsModal open sizes={data.sizes} onClose={() => setSizesOpen(false)}
          onSaved={(sizes) => { setData((d) => ({ ...d, sizes })); setSizesOpen(false); }} />
      )}
      <ConfirmDialog open={!!hardDel} onClose={() => setHardDel(null)} onConfirm={() => hardDel && void hardDelete(hardDel)}
        variant="danger" title="ลบโปรเจกต์ถาวร"
        message={<>ลบ <b>{hardDel?.name}</b> ถาวร — <b>กู้คืนไม่ได้อีก</b> (ใบงานและสินค้าที่ผูกไว้ไม่ถูกลบ)</>}
        confirmText="ลบถาวร" requireTyped={hardDel?.name} />
    </div>
  );
}

// ─── การ์ดโปรเจกต์ ──────────────────────────────────────────────────────────
function ProjectCard({ row, phone, busy, canEdit, canApprove, onOpen, onDuplicate, onTrash, onStatus }: {
  row: StudioListRow; phone: boolean; busy: boolean; canEdit: boolean; canApprove: boolean;
  onOpen: () => void; onDuplicate: () => void; onTrash: () => void; onStatus: (to: StudioStatus) => void;
}) {
  const st = statusInfo(row.status);
  const cover = imgUrl(row.cover_key);
  const more = row.products.length > 1 ? ` +${row.products.length - 1}` : "";
  return (
    <div className={`group overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-slate-300 hover:shadow-sm ${busy ? "opacity-60" : ""}`}>
      <button type="button" onClick={onOpen} className="relative block w-full text-left" aria-label={`เปิด ${row.name}`}>
        <div className={`flex w-full items-end bg-slate-100 bg-cover bg-center p-2 ${phone ? "aspect-[16/7]" : "aspect-[4/5]"}`}
          style={cover ? { backgroundImage: `url("${cover}")` } : undefined}>
          {!cover && <Icon name="photo" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-3xl text-slate-300" />}
          <ToneChip tone={st.tone} size="sm">{st.th}</ToneChip>
        </div>
      </button>
      <div className="space-y-0.5 p-2.5">
        <button type="button" onClick={onOpen} className="block w-full truncate text-left text-sm font-medium text-slate-800 hover:text-violet-700">{row.name}</button>
        <div className="truncate text-xs text-slate-500">
          {[row.brand_name, row.sizes.map((s) => s.label).join(" · ")].filter(Boolean).join(" · ") || "—"}
        </div>
        <div className="flex items-center gap-2 truncate text-xs text-slate-500">
          {row.products[0] && <span className="inline-flex min-w-0 items-center gap-1 truncate"><Icon name="shopping-bag" />{row.products[0].code}{more}</span>}
          {row.creative_task && (
            <Link href={`/tasks?task=${row.creative_task.id}`} className="inline-flex shrink-0 items-center gap-1 text-violet-600 hover:underline" title={row.creative_task.title}>
              <Icon name="link" />{row.creative_task.task_no || "ใบงาน"}
            </Link>
          )}
        </div>
        <div className="flex items-center gap-1 pt-1 text-xs text-slate-400">
          <span className="min-w-0 flex-1 truncate">{row.created_by_name ? `${row.created_by_name} · ` : ""}{formatDateTime(row.updated_at)}</span>
          {canApprove && row.status === "review" && (
            <>
              <button type="button" disabled={busy} onClick={() => onStatus("working")} className="rounded-md border border-slate-300 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50">ส่งกลับแก้</button>
              <button type="button" disabled={busy} onClick={() => onStatus("approved")} className="rounded-md bg-emerald-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-emerald-700">อนุมัติ</button>
            </>
          )}
          {canEdit && !phone && (
            <>
              <button type="button" disabled={busy} onClick={onDuplicate} title="ทำซ้ำ" aria-label="ทำซ้ำ" className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Icon name="copy" /></button>
              <button type="button" disabled={busy} onClick={onTrash} title="ย้ายไปถังขยะ" aria-label="ย้ายไปถังขยะ" className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon name="trash" /></button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── ถังขยะ ──────────────────────────────────────────────────────────────
function TrashList({ rows, canRestore, canHardDelete, busyId, onRestore, onHardDelete }: {
  rows: StudioListRow[]; canRestore: boolean; canHardDelete: boolean; busyId: string | null;
  onRestore: (r: StudioListRow) => void; onHardDelete: (r: StudioListRow) => void;
}) {
  if (!rows.length) return <EmptyState icon={<Icon name="trash" />} title="ถังขยะว่าง" hint="โปรเจกต์ที่ลบจะมาอยู่ที่นี่ก่อน กู้คืนได้ทุกเมื่อ" />;
  return (
    <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
      {rows.map((r) => (
        <div key={r.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 ${busyId === r.id ? "opacity-60" : ""}`}>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-slate-800">{r.name}</div>
            <div className="text-xs text-slate-400">{r.brand_name ? `${r.brand_name} · ` : ""}ลบเมื่อ {formatDateTime(r.deleted_at)}</div>
          </div>
          {canRestore && (
            <button type="button" onClick={() => onRestore(r)} className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100">
              <Icon name="arrow-back-up" /> กู้คืน
            </button>
          )}
          {canHardDelete && (
            <button type="button" onClick={() => onHardDelete(r)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-500 hover:bg-rose-50 hover:text-rose-600">
              <Icon name="trash-x" /> ลบถาวร
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
